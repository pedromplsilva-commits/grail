import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Fetched, RetailerProduct } from '../src/domain/types.ts';
import type { Retailer } from '../src/ingest/retailer.ts';
import type { ChangeEvent, Snapshot } from '../src/watch/changes.ts';
import { knownUrls, routeUrls, runForever, runPass } from '../src/watch/schedule.ts';
import type { WatchDeps } from '../src/watch/schedule.ts';

const urlFor = (retailer: string, sku: string): string => `https://${retailer}.test/produto/p-${sku}.html`;

const product = (sku: string, inStock: boolean, retailer = 'continente'): RetailerProduct => ({
  retailer,
  sku,
  url: urlFor(retailer, sku),
  title: `Pokémon - Cartas TCG Booster ${sku}`,
  inStock,
});

const live = (sku: string, inStock: boolean, retailer = 'continente'): Fetched => ({
  state: 'live',
  product: product(sku, inStock, retailer),
});

/**
 * A retailer that records what it was asked for and answers from a script.
 *
 * `owns` is a host check, which is what a real retailer's is — the routing this exercises is the
 * only thing standing between a second retailer's URLs and the first retailer's reading of them.
 */
function stubRetailer(name: string, passes: string[], answers: { discover: Fetched[]; refresh: Fetched[] }): Retailer {
  return {
    name,
    owns: (url) => url.startsWith(`https://${name}.test/`),
    discover: async () => {
      passes.push(`${name}:discover`);
      return answers.discover;
    },
    refresh: async (urls) => {
      passes.push(`${name}:refresh:${urls.length}`);
      return answers.refresh;
    },
  };
}

/** An in-memory store, so a pass can be observed without touching disk. */
function harness(initial: Snapshot | null = null, retailers?: readonly Retailer[]) {
  let snapshot = initial;
  const events: ChangeEvent[] = [];
  const log: string[] = [];
  const passes: string[] = [];
  let tick = 0;

  const deps: WatchDeps = {
    retailers:
      retailers ??
      [
        stubRetailer('continente', passes, {
          discover: [live('a', true), live('b', false)],
          refresh: [live('a', true), live('b', true)],
        }),
      ],
    readSnapshot: () => snapshot,
    writeSnapshot: (s) => {
      snapshot = s;
    },
    appendEvents: (e) => events.push(...e),
    now: () => new Date(Date.UTC(2026, 8, 30, 0, 0, tick++)).toISOString(),
    log: (m) => log.push(m),
  };

  return { deps, events, log, passes, snapshot: () => snapshot };
}

describe('a single pass', () => {
  it('discovers on a cold start and emits nothing', async () => {
    const h = harness();
    const { events } = await runPass('discover', h.deps);
    assert.deepEqual(events, []);
    assert.equal(Object.keys(h.snapshot()?.products ?? {}).length, 2);
  });

  it('falls back to discovery when a refresh has nothing to refresh', async () => {
    // A refresh over an empty snapshot would do nothing, forever, in silence.
    const h = harness();
    await runPass('refresh', h.deps);
    assert.deepEqual(h.passes, ['continente:discover']);
  });

  it('refreshes only the URLs it already knows', async () => {
    const h = harness();
    await runPass('discover', h.deps);
    await runPass('refresh', h.deps);
    assert.deepEqual(h.passes, ['continente:discover', 'continente:refresh:2']);
  });

  it('folds a refresh into events the same way a discovery would', async () => {
    const h = harness();
    await runPass('discover', h.deps); // b is out of stock
    const { events } = await runPass('refresh', h.deps); // b comes back
    assert.equal(events.length, 1);
    assert.equal(events[0]?.kind, 'restock');
    assert.equal(events[0]?.key, 'continente:b');
  });

  it('notifies the alert hook only when something changed', async () => {
    const seen: ChangeEvent[][] = [];
    const h = harness();
    const deps = {
      ...h.deps,
      onEvents: (e: readonly ChangeEvent[]): void => {
        seen.push([...e]);
      },
    };
    await runPass('discover', deps); // cold start, silent
    await runPass('refresh', deps); // one restock
    await runPass('refresh', deps); // nothing new
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.[0]?.kind, 'restock');
  });

  // The hook sends push. A pass that resolved while delivery was still in flight would let the loop
  // sleep on notifications that had not gone out, and start the next crawl on top of them.
  it('waits for an async alert hook before the pass resolves', async () => {
    let settled = false;
    const h = harness();
    const deps = {
      ...h.deps,
      onEvents: async (): Promise<void> => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        settled = true;
      },
    };
    await runPass('discover', deps); // cold start, silent
    await runPass('refresh', deps); // one restock
    assert.equal(settled, true);
  });
});

describe('the loop', () => {
  it('keeps the snapshot intact when a pass throws, and carries on', async () => {
    const h = harness();
    await runPass('discover', h.deps);
    const before = JSON.stringify(h.snapshot());

    // Both passes fail, so every iteration of the loop is a failed one. If only `refresh` threw,
    // the loop's opening discovery would succeed and move the snapshot on its own.
    const down = async (): Promise<never> => { throw new Error('retailer down'); };
    const failing: WatchDeps = {
      ...h.deps,
      retailers: [{ name: 'continente', owns: () => true, discover: down, refresh: down }],
    };
    const controller = new AbortController();
    const loop = runForever(failing, controller.signal, { refreshMs: 1, discoverMs: 60_000 });
    await new Promise((r) => setTimeout(r, 20));
    controller.abort();
    await loop;

    assert.equal(JSON.stringify(h.snapshot()), before);
    assert.ok(h.log.some((l) => l.includes('retailer down')));
  });

  it('runs discovery first, then refreshes until discovery is due again', async () => {
    const h = harness();
    const controller = new AbortController();
    const loop = runForever(h.deps, controller.signal, { refreshMs: 1, discoverMs: 60_000 });
    await new Promise((r) => setTimeout(r, 25));
    controller.abort();
    await loop;

    assert.equal(h.passes[0], 'continente:discover');
    assert.ok(h.passes.length > 1);
    assert.ok(h.passes.slice(1).every((p) => p.includes(':refresh:')));
  });

  it('stops promptly when aborted', async () => {
    const h = harness();
    const controller = new AbortController();
    const started = Date.now();
    const loop = runForever(h.deps, controller.signal, { refreshMs: 60_000, discoverMs: 60_000 });
    await new Promise((r) => setTimeout(r, 10));
    controller.abort();
    await loop;
    assert.ok(Date.now() - started < 5_000, 'did not sit out the full refresh interval');
  });
});

describe('more than one retailer', () => {
  const two = (passes: string[]): Retailer[] => [
    stubRetailer('continente', passes, {
      discover: [live('a', true)],
      refresh: [live('a', true)],
    }),
    stubRetailer('elsewhere', passes, {
      discover: [live('a', false, 'elsewhere')],
      refresh: [live('a', true, 'elsewhere')],
    }),
  ];

  it('hands each retailer only the URLs it can read', async () => {
    // The defect this prevents: continente signals a delisting with a 302, so a continente reader
    // pointed at another store's URL does not fail — it reports a live product as gone. The refresh
    // pass gets its URLs back out of the snapshot, where they are only strings, so routing is the
    // one thing keeping those readings apart.
    const h = harness(null, two([]));
    const passes: string[] = [];
    const deps = { ...h.deps, retailers: two(passes) };

    await runPass('discover', deps);
    await runPass('refresh', deps);

    assert.deepEqual(passes.slice(0, 2), ['continente:discover', 'elsewhere:discover']);
    assert.deepEqual(passes.slice(2), ['continente:refresh:1', 'elsewhere:refresh:1']);
  });

  it('keys the same SKU at two retailers as two products', async () => {
    const passes: string[] = [];
    const h = harness(null, two(passes));
    await runPass('discover', h.deps);
    assert.deepEqual(Object.keys(h.snapshot()?.products ?? {}).sort(), ['continente:a', 'elsewhere:a']);
  });

  it('lets one retailer fail without costing the others their pass', async () => {
    const passes: string[] = [];
    const h = harness(null, [
      { name: 'broken', owns: (u) => u.includes('broken'), discover: async () => { throw new Error('banned'); }, refresh: async () => [] },
      ...two(passes).slice(0, 1),
    ]);

    const { events } = await runPass('discover', h.deps);
    assert.deepEqual(events, [], 'cold start is silent');
    assert.deepEqual(Object.keys(h.snapshot()?.products ?? {}), ['continente:a'], 'the working retailer still landed');
    assert.ok(h.log.some((l) => l.includes('broken failed: banned')));
  });

  it('treats every retailer failing as a failed pass, not as an empty catalogue', async () => {
    // Folding an all-down pass in would stamp a fresh `takenAt` on a snapshot nothing was read
    // into. Throwing leaves it exactly as it was, and the loop simply tries again.
    const h = harness();
    await runPass('discover', h.deps);
    const before = JSON.stringify(h.snapshot());

    const down = async (): Promise<never> => { throw new Error('banned'); };
    const deps: WatchDeps = {
      ...h.deps,
      retailers: [
        { name: 'one', owns: () => true, discover: down, refresh: down },
        { name: 'two', owns: () => false, discover: down, refresh: down },
      ],
    };
    await assert.rejects(() => runPass('discover', deps), /all 2 retailer\(s\) failed/);
    assert.equal(JSON.stringify(h.snapshot()), before);
  });
});

describe('routeUrls', () => {
  const a: Retailer = { name: 'a', owns: (u) => u.startsWith('https://a.test/'), discover: async () => [], refresh: async () => [] };
  const b: Retailer = { name: 'b', owns: (u) => u.startsWith('https://b.test/'), discover: async () => [], refresh: async () => [] };

  it('splits URLs between the retailers that claim them', () => {
    const routed = routeUrls([a, b], ['https://a.test/1', 'https://b.test/1', 'https://a.test/2']);
    assert.deepEqual(routed.get(a), ['https://a.test/1', 'https://a.test/2']);
    assert.deepEqual(routed.get(b), ['https://b.test/1']);
  });

  it('drops a URL nobody claims rather than guessing at an owner', () => {
    // This is what a retailer being taken out of the list looks like while its products are still
    // in the snapshot. Unreached products keep their previous state, so silence is the truth here —
    // the alternative is a wave of false delistings the moment a retailer is disabled.
    const routed = routeUrls([a], ['https://a.test/1', 'https://gone.test/1']);
    assert.deepEqual([...routed.values()], [['https://a.test/1']]);
  });
});

describe('knownUrls', () => {
  it('includes delisted products, because a delisting can be reversed', async () => {
    const h = harness();
    await runPass('discover', h.deps);
    const snapshot = h.snapshot();
    const key = Object.keys(snapshot?.products ?? {})[0] ?? '';
    if (snapshot) snapshot.products[key] = { ...snapshot.products[key]!, stock: 'delisted' };
    assert.equal(knownUrls(snapshot).length, 2);
  });

  it('is empty for a cold start', () => {
    assert.deepEqual(knownUrls(null), []);
  });
});

/**
 * Discovering on evidence rather than on a timer.
 *
 * The six-hour discovery timer is why the 30th-anniversary launch was missed on 2026-10-26: the
 * products were listed and buyable, and the loop did not look until they had sold out. No change
 * to the alert rules could have caught that, because nothing had been fetched to alert about.
 */
describe('discovery triggered by a catalogue stamp', () => {
  /** A retailer whose catalogue marker the test drives directly. */
  function stamped(passes: string[], stamp: () => string | null): Retailer {
    const base = stubRetailer('continente', passes, {
      discover: [live('a', true)],
      refresh: [live('a', true)],
    });
    return { ...base, catalogueStamp: async () => stamp() };
  }

  it('discovers when the stamp moves, without waiting for the timer', async () => {
    const passes: string[] = [];
    let stamp = '2026-10-26T16:00:03+00:00';
    const h = harness(null, [stamped(passes, () => stamp)]);
    const controller = new AbortController();

    // A discovery floor far beyond anything this test will reach: every discover below is the
    // stamp's doing, never the timer's.
    const loop = runForever(h.deps, controller.signal, { refreshMs: 1, discoverMs: 60 * 60_000 });
    await new Promise((r) => setTimeout(r, 30));
    stamp = '2026-10-26T17:00:03+00:00';
    await new Promise((r) => setTimeout(r, 30));
    controller.abort();
    await loop;

    const discovers = passes.filter((p) => p.includes(':discover')).length;
    assert.ok(discovers >= 2, `expected a discover per stamp, saw ${discovers} in ${passes.length} passes`);
  });

  it('does not re-discover while the stamp holds still', async () => {
    const passes: string[] = [];
    const h = harness(null, [stamped(passes, () => 'fixed')]);
    const controller = new AbortController();

    const loop = runForever(h.deps, controller.signal, { refreshMs: 1, discoverMs: 60 * 60_000 });
    await new Promise((r) => setTimeout(r, 40));
    controller.abort();
    await loop;

    const discovers = passes.filter((p) => p.includes(':discover')).length;
    assert.equal(discovers, 1, 'the cold start looks once, then the 17 MB is not paid for again');
    assert.ok(passes.length > 1, 'and the cheap refresh keeps running');
  });

  it('falls back to the timer when a retailer cannot answer', async () => {
    const passes: string[] = [];
    // `catalogueStamp` returning null is the unparseable-sitemap case. Presuming "unchanged" there
    // would mean never discovering again, so the floor has to carry it.
    const h = harness(null, [stamped(passes, () => null)]);
    const controller = new AbortController();

    const loop = runForever(h.deps, controller.signal, { refreshMs: 1, discoverMs: 10 });
    await new Promise((r) => setTimeout(r, 50));
    controller.abort();
    await loop;

    assert.ok(
      passes.filter((p) => p.includes(':discover')).length >= 2,
      'the timer still fires without a usable stamp'
    );
  });
});

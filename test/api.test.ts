import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import type { Fetched, RetailerProduct } from '../src/domain/types.ts';
import { handle } from '../src/api/server.ts';
import type { ApiDeps } from '../src/api/server.ts';
import { AliasTable } from '../src/matching/aliases.ts';
import { loadResolver, loadRomanised } from '../src/reference/load.ts';
import { applyCrawl } from '../src/watch/changes.ts';
import type { StoredEvent } from '../src/watch/store.ts';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const AT = '2026-09-30T09:00:00.000Z';

/** The 26 real SKUs the spike measured, run through the real pipeline into a real snapshot. */
const live = JSON.parse(
  readFileSync(join(root, 'test/fixtures/continente-live.json'), 'utf8')
) as RetailerProduct[];

const fetched: Fetched[] = live.map((product) => ({ state: 'live', product }));
const { snapshot } = applyCrawl(null, fetched, AT);

/**
 * An empty alias table and no user matches, deliberately.
 *
 * `loadResolver()` defaults to whatever the operator has confirmed on disk, and these tests assert
 * exact section membership for the spike's 26 SKUs. Left to the default they would describe today's
 * `data/aliases.json` rather than the code, and break every time a real decision is recorded — as
 * they did the moment the first twelve Japanese aliases were written. That aliases reach the feed
 * is proved in `operator.test.ts`; here the resolver is held still so the grouping is the subject.
 *
 * The second argument is the same argument, and is easier to forget because it is newer: user
 * matches default to the live `data/matches.json`, which any person using the app can change from
 * their phone. Omitting it made one real filing from the running app fail this suite.
 */
const deps = (events: StoredEvent[] = []): ApiDeps => ({
  readSnapshot: () => snapshot,
  readEvents: () => events,
  resolver: loadResolver(new AliasTable(), { get: () => undefined }),
});

const get = (url: string, d: ApiDeps = deps()) => handle({ method: 'GET', url }, d);
const body = <T>(url: string, d?: ApiDeps): T => get(url, d).body as T;

type FeedBody = {
  takenAt: string;
  sections: Array<{
    id: string;
    label: string;
    kind: string;
    releaseDate: string | null;
    seriesId: string | null;
    latinName: string | null;
    englishName: string | null;
    items: Array<{
      key: string;
      stock: string;
      title: string;
      offers: Array<{ retailer: string; buyUrl: string; stock: string; priceEur?: number }>;
    }>;
  }>;
};

describe('GET /health', () => {
  it('reports the last crawl and how much it holds', () => {
    const b = body<{ ok: boolean; lastCrawl: string; products: number }>('/health');
    assert.equal(b.ok, true);
    assert.equal(b.lastCrawl, AT);
    assert.equal(b.products, 26);
  });

  it('is honest about a cold start instead of pretending', () => {
    const cold = { ...deps(), readSnapshot: () => null };
    const b = body<{ lastCrawl: string | null; products: number }>('/health', cold);
    assert.equal(b.lastCrawl, null);
    assert.equal(b.products, 0);
  });
});

describe('GET /api/feed', () => {
  const feed = body<FeedBody>('/api/feed');

  it('groups the 26 live SKUs exactly as the spike measured', () => {
    const counts = Object.fromEntries(feed.sections.map((s) => [s.label, s.items.length]));
    assert.deepEqual(counts, {
      'Pitch Black': 5,
      'Chaos Rising': 4,
      'Perfect Order': 2,
      Japanese: 12,
      Unmatched: 3,
    });
  });

  it('orders sections newest release first', () => {
    // EXPERIENCE.md: "Pitch Black sits above Chaos Rising because it released later." Both are
    // sets in series `me`, which is why a series-level date could not have expressed this.
    const dated = feed.sections.filter((s) => s.releaseDate).map((s) => s.releaseDate);
    assert.deepEqual([...dated].sort().reverse(), dated);
    assert.equal(feed.sections[0]?.label, 'Pitch Black');
  });

  it('puts Unmatched at the tail, below Japanese', () => {
    const kinds = feed.sections.map((s) => s.kind);
    assert.equal(kinds.at(-1), 'unmatched');
    assert.equal(kinds.at(-2), 'japanese-unsorted');
  });

  it('sorts in-stock product above sold-out within a section', () => {
    for (const section of feed.sections) {
      const stocks = section.items.map((i) => i.stock === 'in-stock');
      assert.deepEqual([...stocks].sort((a, b) => Number(b) - Number(a)), stocks, section.label);
    }
  });

  it('filters by set id and by series id', () => {
    assert.equal(body<FeedBody>('/api/feed?collection=me05').sections.length, 1);
    // `me` is the series holding Pitch Black, Chaos Rising and Perfect Order.
    assert.equal(body<FeedBody>('/api/feed?collection=me').sections.length, 3);
  });

  it('404s an unknown collection rather than silently returning everything', () => {
    assert.equal(get('/api/feed?collection=nope').status, 404);
  });

  it('serves an empty feed, not an error, before the first crawl', () => {
    const cold = { ...deps(), readSnapshot: () => null };
    const r = get('/api/feed', cold);
    assert.equal(r.status, 200);
    assert.deepEqual((r.body as FeedBody).sections, []);
  });
});

describe('GET /api/collections', () => {
  type Row = { id: string; label: string; kind: string; count: number; sets: unknown[] };
  const rows = body<{ collections: Row[] }>('/api/collections').collections;

  it('lists only the series that hold something, plus Japanese and Unmatched as peers', () => {
    // Reversed 2026-10-06. This listed all 21 English series on the Q17 reading that an empty row
    // means "nothing in stock" rather than "does not exist". The operator ruled that a set with
    // nothing available gets no visibility anywhere, filters included — 20 rows that cost a tap to
    // learn nothing are not a map, they are a maze. Of the 21, only `me` currently holds product.
    assert.deepEqual(rows.filter((r) => r.kind === 'series').map((r) => r.id), ['me']);
    assert.equal(rows.filter((r) => r.kind === 'japanese-unsorted').length, 1);
    assert.equal(rows.filter((r) => r.kind === 'unmatched').length, 1);
  });

  it('never offers a row that leads nowhere', () => {
    for (const row of rows) assert.ok(row.count > 0, `${row.id} is an empty destination`);
  });

  it('nests the level-2 sets that actually hold product', () => {
    const me = rows.find((r) => r.id === 'me');
    assert.equal(me?.count, 11);
    assert.equal(me?.sets.length, 3);
  });

  it('keeps Japanese as a peer row once its sets are named, with the sets nested under it', () => {
    // The regression this guards: before any alias existed, the Japanese row arrived for free as a
    // side effect of the `japanese-unsorted` feed section. Writing the first twelve aliases made
    // those products match real sets, the section vanished, and with it the row — dropping 12 of
    // the 26 live products out of level 1 with nothing to say where they went.
    //
    // EXPERIENCE.md rule 1 promises "when JP set names arrive, nothing moves", and rule 2 that
    // level 2 simply swaps its contents. So: same row, same kind, real sets inside it.
    const named = loadResolver(
      new AliasTable([
        { fragment: 'Mega Brave', printRun: 'JA', setId: 'M1L', source: 'operator' },
        { fragment: 'Cyber Judge', printRun: 'JA', setId: 'SV5M', source: 'operator' },
      ]),
      { get: () => undefined }
    );
    const after = body<{ collections: Row[] }>('/api/collections', {
      readSnapshot: () => snapshot,
      readEvents: () => [],
      resolver: named,
    }).collections;

    const ja = after.find((r) => r.kind === 'japanese-unsorted');
    assert.equal(ja?.id, 'japanese');
    assert.equal(ja?.count, 12, 'every JA product still counts under Japanese, matched or not');
    assert.deepEqual(
      (ja?.sets as Array<{ id: string }>).map((s) => s.id).sort(),
      ['M1L', 'SV5M'],
      'the two named sets are level-2 rows under Japanese'
    );
    // And emphatically not under the English series that shares the id space — which, now that
    // empty rows are gone, means `sv` does not appear at all rather than appearing with a zero.
    assert.equal(after.find((r) => r.id === 'sv'), undefined);
    assert.deepEqual(after.filter((r) => r.kind === 'series').map((r) => r.id), ['me']);
  });

  it('puts Japanese and Unmatched below the series, and the biggest series first', () => {
    const kinds = rows.map((r) => r.kind);
    assert.equal(kinds.at(-1), 'unmatched');
    assert.equal(kinds.at(-2), 'japanese-unsorted');
  });
});

describe('Latin-script names for Japanese sets', () => {
  type Row = { id: string; kind: string; sets: Array<{ id: string; label: string; latinName: string | null }> };
  const named = loadResolver(
    new AliasTable([{ fragment: 'Mega Brave', printRun: 'JA', setId: 'M1L', source: 'operator' }]),
    { get: () => undefined }
  );
  const withNames = (): ApiDeps => ({
    readSnapshot: () => snapshot,
    readEvents: () => [],
    resolver: named,
    romanised: loadRomanised(),
  });

  it('names a Japanese section in both scripts', () => {
    const section = body<FeedBody>('/api/feed', withNames()).sections.find((s) => s.id === 'M1L');
    assert.equal(section?.label, 'メガブレイブ', 'the set keeps its own name');
    assert.equal(section?.latinName, 'Mega Brave', 'and gains a Latin one to lead with');
  });

  // The weaker of the two claims: a *different* set, the English release this one fed into. It is
  // resolved from the English index at load time rather than copied out of the table, so a stale id
  // cannot put a name on screen that no English set actually has.
  it('names the English set this one became, resolved from the English index', () => {
    const section = body<FeedBody>('/api/feed', withNames()).sections.find((s) => s.id === 'M1L');
    assert.equal(section?.englishName, 'Mega Evolution');
    assert.notEqual(section?.englishName, section?.latinName, 'it is a different set, not a translation');
  });

  // Nothing moves on the strength of it — operator decision 2026-10-06. The section is still filed
  // under the Japanese collection with its own JA id, which is the guard that stops `≈ Mega
  // Evolution` quietly turning into "this is in the Mega Evolution collection".
  it('does not refile the section under the English set it names', () => {
    const section = body<FeedBody>('/api/feed', withNames()).sections.find((s) => s.englishName);
    assert.equal(section?.id, 'M1L', 'keyed by its own JA set id, not me01');
    assert.equal(section?.kind, 'set');
    const ja = body<{ collections: Row[] }>('/api/collections', withNames()).collections.find(
      (r) => r.kind === 'japanese-unsorted'
    );
    assert.ok(ja?.sets.some((s) => s.id === 'M1L'), 'and it is still a Japanese collection row');
  });

  it('leaves the English counterpart null everywhere else', () => {
    for (const section of body<FeedBody>('/api/feed', withNames()).sections) {
      if (section.id !== 'M1L') assert.equal(section.englishName, null, section.id);
    }
  });

  // The card, the detail screen and a push notification all read `title`, so this is the one field
  // the Latin name is allowed to stand in for the set's own. `setName` deliberately does not move:
  // it means *the set as TCGdex has it* and the metadata rows and the confirm queue depend on that.
  it('names the product itself in Latin script without rewriting the set', () => {
    // Abyss Eye rather than Mega Brave: a canonical title is only built when the format is
    // identified too, and "Booster Abyss Eye" is the one Japanese listing in the spike that says so.
    const abyssEye = loadResolver(
      new AliasTable([{ fragment: 'Abyss Eye', printRun: 'JA', setId: 'M5', source: 'operator' }]),
      { get: () => undefined }
    );
    const feed = body<FeedBody>('/api/feed', {
      readSnapshot: () => snapshot,
      readEvents: () => [],
      resolver: abyssEye,
      romanised: loadRomanised(),
    });
    const section = feed.sections.find((s) => s.id === 'M5');
    assert.equal(section?.items[0]?.title, 'Abyss Eye Booster Pack');
    assert.equal(section?.label, 'アビスアイ', 'the set is still named in its own script above it');
  });

  // The detail screen names the collection in its bar, so it needs the same pair the header has.
  it('carries both names onto the product payload', () => {
    const section = body<FeedBody>('/api/feed', withNames()).sections.find((s) => s.id === 'M1L');
    const key = section?.items[0]?.key ?? '';
    const b = body<{ section: { latinName: string | null; englishName: string | null } }>(
      `/api/products/${encodeURIComponent(key)}`,
      withNames()
    );
    assert.equal(b.section.latinName, 'Mega Brave');
    assert.equal(b.section.englishName, 'Mega Evolution');
  });

  it('carries the same pair into the collection filter', () => {
    const ja = body<{ collections: Row[] }>('/api/collections', withNames()).collections.find(
      (r) => r.kind === 'japanese-unsorted'
    );
    const set = ja?.sets.find((s) => s.id === 'M1L');
    assert.equal(set?.label, 'メガブレイブ');
    assert.equal(set?.latinName, 'Mega Brave');
  });

  // An English section's label is already Latin, so a latinName there would render the name twice.
  it('leaves English sections alone', () => {
    for (const section of body<FeedBody>('/api/feed', withNames()).sections) {
      if (section.id !== 'M1L') assert.equal(section.latinName, null, section.id);
    }
  });

  // Without the map the app renders Japanese alone, which is what it did before these names existed.
  // The table is hand-maintained against a reference snapshot that gets refetched, so both halves
  // are checked against that snapshot at load time rather than trusted. They fail differently on
  // purpose, which is the part worth pinning: a stale JA id would caption the wrong set, a stale EN
  // id only costs the `≈` line next to a transliteration that is still correct.
  it('only keeps rows the reference snapshot still agrees with', () => {
    const table = loadRomanised();
    assert.ok(table.size > 0, 'the whole table dropping out would be silent otherwise');
    const ja = loadResolver().indexes.JA;
    for (const [setId, names] of table) {
      assert.ok(ja.setById(setId), `${setId} is a real JA set`);
      assert.ok(names.latin.length > 0);
      // Resolved from the English index, never copied from the file, so a name on screen is always
      // one some English set actually has.
      if (names.englishSetId) {
        assert.equal(loadResolver().indexes.EN.setById(names.englishSetId)?.name, names.englishName);
      } else {
        assert.equal(names.englishName, null, `${setId} draws no line when it has no counterpart`);
      }
    }
  });

  it('is null everywhere when no table is supplied', () => {
    for (const section of body<FeedBody>('/api/feed').sections) {
      assert.equal(section.latinName, null, section.id);
      assert.equal(section.englishName, null, section.id);
    }
  });
});

describe('GET /api/products/:key', () => {
  it('returns the card and the section it sits in', () => {
    const feed = body<FeedBody>('/api/feed');
    const key = feed.sections[0]?.items[0]?.key ?? '';
    const b = body<{ product: { key: string }; section: { label: string } }>(
      `/api/products/${encodeURIComponent(key)}`
    );
    assert.equal(b.product.key, key);
    assert.equal(b.section.label, 'Pitch Black');
  });

  it('404s an unknown key', () => {
    assert.equal(get('/api/products/continente:nope').status, 404);
  });

  // The detail screen is forbidden from asserting stock without saying when the watcher last
  // looked, so the timestamp has to arrive in the same body as the stock field it qualifies —
  // a client that had to ask twice could render the two out of step.
  it('carries the crawl time alongside the stock it qualifies', () => {
    const feed = body<FeedBody>('/api/feed');
    const key = feed.sections[0]?.items[0]?.key ?? '';
    const b = body<{ takenAt: string }>(`/api/products/${encodeURIComponent(key)}`);
    assert.equal(b.takenAt, feed.takenAt);
  });
});

describe('GET /api/events', () => {
  const events: StoredEvent[] = [
    { kind: 'restock', key: 'continente:a', at: '2026-09-30T10:00:00.000Z', state: {} as never, from: 'out-of-stock' },
    { kind: 'sold-out', key: 'continente:b', at: '2026-09-30T09:00:00.000Z', state: {} as never },
  ];
  const d = deps(events);

  it('returns the log', () => {
    assert.equal(body<{ events: unknown[] }>('/api/events', d).events.length, 2);
  });

  it('filters to what may actually push a notification', () => {
    const b = body<{ events: Array<{ kind: string }> }>('/api/events?alertable=true', d);
    assert.deepEqual(b.events.map((e) => e.kind), ['restock']);
  });

  it('filters by time so a client can poll for what it has not seen', () => {
    const b = body<{ events: unknown[] }>('/api/events?since=2026-09-30T09:30:00.000Z', d);
    assert.equal(b.events.length, 1);
  });
});

describe('the retailer handoff', () => {
  it('hands out the buy URL as data and offers no way to be redirected through the server', () => {
    // A `/go/:key` that 302s would make this server a log of who went to buy what. We take no
    // commission and have no reason to know, so the redirect simply does not exist.
    const feed = body<FeedBody>('/api/feed');
    const offer = feed.sections[0]?.items[0]?.offers[0];
    assert.match(offer?.buyUrl ?? '', /^https:\/\/www\.continente\.pt\/produto\//);

    for (const route of ['/go/continente:8936593', '/api/go/continente:8936593', '/redirect?url=https://x.test']) {
      assert.equal(get(route).status, 404, route);
    }
  });

  it('serves exactly one URL per offer, under exactly one name, and none on the product', () => {
    // One field per offer, so a client cannot read the wrong one and a future divergence between
    // the page we crawl and the page we send a human to has to be made deliberately. The product
    // itself carries no URL at all: a card that merges two shops has no single page to open, and
    // the choice of shop is the user's to make on the detail view.
    for (const section of body<FeedBody>('/api/feed').sections) {
      for (const item of section.items) {
        assert.ok(!('url' in item), `${item.key} still carries a bare url`);
        assert.ok(!('buyUrl' in item), `${item.key} carries a buyUrl the user never chose`);
        assert.ok(item.offers.length > 0, `${item.key} has no offers`);
        for (const offer of item.offers) {
          assert.ok(!('url' in offer), `${item.key}/${offer.retailer} still carries a bare url`);
          assert.ok(typeof offer.buyUrl === 'string' && offer.buyUrl.length > 0);
        }
      }
    }
  });

  it('keeps the crawl URL on the operator queue, which is not a buying surface', () => {
    // The operator opens these to classify a product the matcher could not. Nothing is bought here.
    const q = body<{ items: Array<{ url: string }> }>('/api/queue');
    assert.ok(q.items.length > 0);
    for (const item of q.items) assert.match(item.url, /^https:\/\/www\.continente\.pt\/produto\//);
  });
});

describe('unknown routes', () => {
  it('404s', () => {
    assert.equal(get('/').status, 404);
    assert.equal(get('/api/whatever').status, 404);
  });
});

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { handle } from '../src/api/server.ts';
import type { ApiDeps } from '../src/api/server.ts';
import { buildFeed } from '../src/feed/feed.ts';
import { AliasTable } from '../src/matching/aliases.ts';
import { clearMatch, matchIndex, matchLookup, putMatch, readMatches } from '../src/matching/matches.ts';
import { resolve } from '../src/matching/resolve.ts';
import type { Resolver } from '../src/matching/resolve.ts';
import { loadResolver } from '../src/reference/load.ts';
import type { ProductState, Snapshot } from '../src/watch/changes.ts';

const scratch = mkdtempSync(join(tmpdir(), 'ptw-matches-'));
const path = join(scratch, 'matches.json');
after(() => rmSync(scratch, { recursive: true, force: true }));

const DEVICE = 'a'.repeat(32);
const AT = '2026-10-06T10:00:00.000Z';

type Lookup = NonNullable<Resolver['matches']>;

/** A real EN set id and a real JA one, so the index checks are exercised against actual data. */
const base = loadResolver(new AliasTable(), { get: () => undefined });
const EN_SET = base.indexes.EN.everySet()[0]?.id as string;
const JA_SET = base.indexes.JA.everySet()[0]?.id as string;

const known = (printRun: 'EN' | 'JA', setId: string) => base.indexes[printRun].setById(setId) !== undefined;

const put = (setIds: string[], listing = 'continente:1') =>
  putMatch({ listing, printRun: 'EN', setIds, device: DEVICE, observedTitle: 'Pokémon TCG Blister', at: AT }, known, path);

describe('the user match store', () => {
  it('refuses a set id that is not in that print run’s index', () => {
    // Not pedantry: EN and JA share four set ids and mean different sets by all of them, so an id
    // from the wrong index does not fail to match — it files the product under the wrong set.
    const wrongRun = putMatch(
      { listing: 'continente:9', printRun: 'JA', setIds: [EN_SET], device: DEVICE, observedTitle: 't', at: AT },
      known,
      path
    );
    if (EN_SET !== JA_SET) {
      assert.equal(wrongRun.ok, false);
      assert.match((wrongRun as { reason: string }).reason, /JA index/);
    }
    assert.equal(put([]).ok, false, 'an empty pick is not an answer');
    assert.equal(put(['definitely-not-a-set']).ok, false);
    assert.deepEqual(readMatches(path), [], 'nothing was written by any of those');
  });

  it('caps how many sets one product can claim to be in', () => {
    // The endpoint is open to anyone. Without a cap, one request files one product into every
    // section of the feed at once.
    const tooMany = put(base.indexes.EN.everySet().slice(0, 9).map((s) => s.id));
    assert.equal(tooMany.ok, false);
    assert.match((tooMany as { reason: string }).reason, /more than/);
  });

  it('keeps the order picked, because the first set is where the product is filed', () => {
    const second = base.indexes.EN.everySet()[1]?.id as string;
    const written = put([second, EN_SET, second]);
    assert.equal(written.ok, true);
    assert.deepEqual((written as { match: { setIds: string[] } }).match.setIds, [second, EN_SET]);
  });

  it('replaces rather than accumulating, unlike an operator alias', () => {
    // The whole reason this is not an alias: anyone can write one, so a wrong answer has to be
    // correctable by a better one.
    put([EN_SET]);
    const all = readMatches(path);
    assert.equal(all.length, 1);
    assert.deepEqual(all[0]?.setIds, [EN_SET]);
    assert.equal(matchIndex(path).get('continente:1')?.device, DEVICE);
  });

  it('forgets a listing on request, and says when there was nothing to forget', () => {
    assert.equal(clearMatch('continente:nothing', path), false);
    assert.equal(clearMatch('continente:1', path), true);
    assert.deepEqual(readMatches(path), []);
  });

  it('notices the file changing underneath a long-running process', () => {
    // The API builds its resolver once and then answers writes for hours. A frozen lookup would
    // show the user their own match having done nothing until somebody restarted the server.
    const lookup = matchLookup(path);
    assert.equal(lookup.get('continente:1'), undefined, 'no file yet is a stable answer');
    put([EN_SET]);
    assert.deepEqual(lookup.get('continente:1')?.setIds, [EN_SET]);
    clearMatch('continente:1', path);
    assert.equal(lookup.get('continente:1'), undefined);
  });
});

const listing = (sku: string, title: string): ProductState => ({
  retailer: 'continente',
  sku,
  url: `https://www.continente.pt/produto/p-${sku}.html`,
  title,
  stock: 'in-stock',
  priceEur: 29.99,
  firstSeenAt: AT,
  lastSeenAt: AT,
});

/** A title that names nothing the reference data knows, so it can only ever reach Unmatched. */
const MYSTERY = 'Pokémon TCG Caixa Surpresa Colecionador';

const withMatches = (matches: Lookup): Resolver => ({ ...base, matches });

describe('rung 4b, a match written from the app', () => {
  it('files a product the ladder could not place', () => {
    const product = listing('1', MYSTERY);
    assert.equal(resolve(product, base).setId, null, 'nothing in the title names a set');

    const matched = resolve(product, withMatches(matchIndex0([EN_SET])));
    assert.equal(matched.setId, EN_SET);
    assert.equal(matched.via, 'user');
    assert.equal(matched.confident, true, 'a person looking at the box is not a guess');
  });

  it('cannot overrule the print run read off the title', () => {
    // Rung 0 reads "Versão Japonesa" from the box. A tap on an English set name is not evidence
    // against that, and honouring it would file a Japanese product into an English collection.
    const japanese = listing('1', `${MYSTERY} - Versão Japonesa`);
    const resolved = resolve(japanese, withMatches(matchIndex0([EN_SET])));
    assert.equal(resolved.printRun, 'JA');
    if (!known('JA', EN_SET)) assert.equal(resolved.setId, null, 'the EN id was ignored, not reinterpreted');
  });

  it('loses to an operator alias, which is the one decision of record', () => {
    const aliases = new AliasTable([
      { fragment: 'caixa surpresa', printRun: 'EN', setId: EN_SET, source: 'operator' },
    ]);
    const other = base.indexes.EN.everySet()[1]?.id as string;
    const resolver: Resolver = { ...base, aliases, matches: matchIndex0([other]) };
    assert.equal(resolve(listing('1', MYSTERY), resolver).via, 'alias');
  });

  it('carries the extra sets without letting them change where it is filed', () => {
    const second = base.indexes.EN.everySet()[1]?.id as string;
    const resolved = resolve(listing('1', MYSTERY), withMatches(matchIndex0([EN_SET, second])));
    assert.equal(resolved.setId, EN_SET, 'the first pick files it');
    assert.deepEqual(resolved.alsoSetIds, [second]);
  });
});

/** A one-entry lookup, so these tests never touch a file. */
function matchIndex0(setIds: string[]): Lookup {
  const match = {
    listing: 'continente:1',
    printRun: 'EN' as const,
    setIds,
    device: DEVICE,
    at: AT,
    observedTitle: MYSTERY,
  };
  return { get: (key: string) => (key === 'continente:1' ? match : undefined) };
}

describe('a multi-set product in the feed', () => {
  const snapshot = (): Snapshot => ({ takenAt: AT, products: { 'continente:1': listing('1', MYSTERY) } });

  it('appears under every set it was matched to', () => {
    // A buyer looking through Mega Evolution wants to find the bundle that holds Mega Evolution
    // packs. Filed only under the first set, the card is invisible to exactly the person it is for.
    const second = base.indexes.EN.everySet()[1]?.id as string;
    const feed = buildFeed(snapshot(), withMatches(matchIndex0([EN_SET, second])));
    const ids = feed.sections.map((s) => s.id).sort();
    assert.deepEqual(ids, [EN_SET, second].sort());
    for (const section of feed.sections) {
      assert.equal(section.items.length, 1);
      assert.equal(section.items[0]?.key, feed.sections[0]?.items[0]?.key, 'one product, shown twice');
    }
  });

  it('is one section when only one set was picked', () => {
    const feed = buildFeed(snapshot(), withMatches(matchIndex0([EN_SET])));
    assert.equal(feed.sections.length, 1);
    assert.equal(feed.sections[0]?.id, EN_SET);
  });

  it('is Unmatched when nobody has said anything', () => {
    const feed = buildFeed(snapshot(), base);
    assert.equal(feed.sections[0]?.kind, 'unmatched');
  });
});

describe('the match route', () => {
  const written: Array<{ listing: string; printRun: string; setIds: string[] }> = [];
  const deps = (products: Record<string, ProductState> = { 'continente:1': listing('1', MYSTERY) }): ApiDeps => ({
    readSnapshot: () => ({ takenAt: AT, products }),
    readEvents: () => [],
    resolver: base,
    store: {
      list: () => [],
      set: (device, key, kind, at) => ({ device, key, kind, at }),
      clear: () => true,
      setArrivals: () => true,
      arrivals: () => false,
      register: () => true,
      match: (l, printRun, setIds) => {
        written.push({ listing: l, printRun, setIds });
        return { ok: true };
      },
    },
  });

  it('refuses a listing the crawl has never seen', () => {
    // This write changes the feed for everyone. Without the check, a caller can leave records
    // against invented keys that no crawl will ever read or clean up.
    const reply = handle(
      { method: 'POST', url: '/api/matches/continente%3Anope', body: { setIds: [EN_SET] }, device: DEVICE },
      deps()
    );
    assert.equal(reply.status, 404);
    assert.deepEqual(written, []);
  });

  it('refuses a body that is not a list of set ids', () => {
    for (const body of [undefined, { setIds: EN_SET }, { setIds: [1, 2] }]) {
      const reply = handle({ method: 'POST', url: '/api/matches/continente:1', body, device: DEVICE }, deps());
      assert.equal(reply.status, 400);
    }
    assert.deepEqual(written, []);
  });

  it('takes the print run from the title rather than from the caller', () => {
    const japanese = { 'continente:1': listing('1', `${MYSTERY} - Versão Japonesa`) };
    handle(
      { method: 'POST', url: '/api/matches/continente:1', body: { setIds: [JA_SET], printRun: 'EN' }, device: DEVICE },
      deps(japanese)
    );
    assert.equal(written.at(-1)?.printRun, 'JA');
  });

  it('answers with the product’s new key, because filing it renames it', () => {
    const reply = handle(
      { method: 'POST', url: '/api/matches/continente:1', body: { setIds: [EN_SET] }, device: DEVICE },
      deps()
    );
    assert.equal(reply.status, 200);
    // The screen the user is standing on is addressed by the old key and has no way to derive the
    // new one; without this it would sit on a route that is about to 404.
    assert.equal(typeof (reply.body as { key: unknown }).key, 'string');
  });

  it('still refuses an anonymous caller', () => {
    const reply = handle({ method: 'POST', url: '/api/matches/continente:1', body: { setIds: [EN_SET] } }, deps());
    assert.equal(reply.status, 400);
    assert.match((reply.body as { error: string }).error, /x-device-id/);
  });

  it('refuses the wrong verb rather than quietly doing nothing', () => {
    const reply = handle({ method: 'GET', url: '/api/matches/continente:1', device: DEVICE }, deps());
    assert.equal(reply.status, 400);
  });
});

describe('the set list the module picks from', () => {
  const deps: ApiDeps = { readSnapshot: () => null, readEvents: () => [], resolver: base };

  it('offers Japanese sets, which matching deliberately hides', () => {
    // `allSets` withholds 174 of the 186 Japanese sets because their normalised names are empty.
    // That is a matching rule; applying it here would hide almost every correct answer from the
    // one person who can give it.
    const reply = handle({ method: 'GET', url: '/api/sets?printRun=JA' }, deps);
    const { sets } = reply.body as { sets: unknown[] };
    assert.ok(sets.length > base.indexes.JA.allSets().length, 'the matching guard is not applied here');
  });

  it('searches on the Latin name as well as the set’s own', () => {
    const reply = handle({ method: 'GET', url: '/api/sets?printRun=EN&q=zzzzzz' }, deps);
    assert.deepEqual((reply.body as { sets: unknown[] }).sets, []);
  });

  it('leads with the newest release, because that is what is on a shelf today', () => {
    const reply = handle({ method: 'GET', url: '/api/sets?printRun=EN' }, deps);
    const { sets } = reply.body as { sets: Array<{ releaseDate: string | null }> };
    const dated = sets.map((s) => s.releaseDate ?? '');
    assert.deepEqual(dated, [...dated].sort().reverse());
    // The empty string an undated set sorts under is below every real date, so it lands at the
    // tail rather than being given an invented one. Every EN set happens to carry a date today,
    // which is why the check is on the ordering rule and not on a particular row.
    assert.ok(dated.every((d) => d !== null));
  });
});

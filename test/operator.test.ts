import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { AliasTable } from '../src/matching/aliases.ts';
import { resolve } from '../src/matching/resolve.ts';
import { appendAlias, readAliases, validateAlias } from '../src/operator/alias-store.ts';
import { buildQueue } from '../src/operator/queue.ts';
import { loadResolver } from '../src/reference/load.ts';
import type { ProductState, Snapshot } from '../src/watch/changes.ts';

/** A scratch aliases file, so a test never writes to the real operator record. */
const scratch = mkdtempSync(join(tmpdir(), 'ptw-aliases-'));
const path = join(scratch, 'aliases.json');
after(() => rmSync(scratch, { recursive: true, force: true }));

/**
 * An empty alias table and no user matches: these tests must not depend on what an operator has
 * confirmed on disk, nor on what anyone has filed from the app. Both stores default to a live file.
 */
const resolver = loadResolver(new AliasTable(), { get: () => undefined });

const state = (sku: string, title: string, stock: ProductState['stock'] = 'in-stock'): ProductState => ({
  retailer: 'continente',
  sku,
  url: `https://www.continente.pt/produto/p-${sku}.html`,
  title,
  stock,
  firstSeenAt: '2026-09-30T00:00:00.000Z',
  lastSeenAt: '2026-09-30T00:00:00.000Z',
});

const snapshotOf = (...products: ProductState[]): Snapshot => ({
  takenAt: '2026-09-30T00:00:00.000Z',
  products: Object.fromEntries(products.map((p) => [`${p.retailer}:${p.sku}`, p])),
});

describe('the confirm queue', () => {
  it('holds only what the ladder could not settle', () => {
    const snapshot = snapshotOf(
      state('1', 'Pokémon - Cartas TCG Pitch Black Booster'), // matches me05 confidently
      state('2', 'Pokémon - Cartas TCG Abyss Eye - Versão Japonesa') // romanised JA, unmatchable
    );
    const queue = buildQueue(snapshot, resolver);
    assert.deepEqual(
      queue.map((i) => i.key),
      ['continente:2']
    );
  });

  it('leaves delisted products alone, since matching a card nobody can buy helps no one', () => {
    const snapshot = snapshotOf(state('2', 'Pokémon - Cartas TCG Abyss Eye - Versão Japonesa', 'delisted'));
    assert.deepEqual(buildQueue(snapshot, resolver), []);
  });

  it('offers Japanese sets the matcher cannot see', () => {
    // The regression that motivated `everySet`: `normalise` keeps only [a-z0-9], so アビスアイ
    // normalises to '' and `allSets` hides it. 174 of 186 JA sets were invisible to the operator,
    // including every correct answer for the current backlog.
    const snapshot = snapshotOf(state('2', 'Pokémon - Cartas TCG Booster Abyss Eye - Versão Japonesa'));
    const [item] = buildQueue(snapshot, resolver);
    assert.equal(item?.printRun, 'JA');
    const offered = item?.candidates.map((c) => c.setId) ?? [];
    assert.ok(offered.includes('M5'), `expected M5 (アビスアイ) among ${offered.join(', ')}`);
  });

  it('orders candidates newest first, because retail stock is new stock', () => {
    const snapshot = snapshotOf(state('2', 'Pokémon - Cartas TCG Nihil Zero Pack - Versão Japonesa'));
    const dates = (buildQueue(snapshot, resolver)[0]?.candidates ?? [])
      .map((c) => c.releaseDate)
      .filter((d): d is string => d !== null);
    assert.deepEqual(dates, [...dates].sort((a, b) => b.localeCompare(a)));
  });

  it('prefers the tied shortlist over generic suggestions when a match was ambiguous', () => {
    const snapshot = snapshotOf(state('3', 'Pokémon - Cartas TCG Pitch Black Chaos Rising Bundle'));
    const [item] = buildQueue(snapshot, resolver);
    // Both sets are named, neither contains the other, so the ladder withholds confidence and the
    // queue hands back exactly those two rather than a list of recent releases.
    assert.match(item?.reason ?? '', /ambiguous between/);
    assert.deepEqual(item?.candidates.map((c) => c.setName).sort(), ['Chaos Rising', 'Pitch Black']);
  });
});

describe('writing an alias', () => {
  it('records the decision and makes the next match confident', () => {
    const written = appendAlias(
      { fragment: 'Abyss Eye', printRun: 'JA', setId: 'M5', source: 'operator' },
      resolver,
      path
    );
    assert.equal(written.ok, true);

    const withAlias = loadResolver(new AliasTable(readAliases(path)), { get: () => undefined });
    const match = resolve(
      {
        retailer: 'continente',
        sku: '2',
        url: 'u',
        title: 'Pokémon - Cartas TCG Booster Abyss Eye - Versão Japonesa',
      },
      withAlias
    );
    assert.equal(match.via, 'alias');
    assert.equal(match.confident, true);
    assert.equal(match.setId, 'M5');
    assert.equal(match.printRun, 'JA');
  });

  it('refuses to retarget a fragment, because aliases are permanent', () => {
    const again = appendAlias(
      { fragment: 'Abyss Eye', printRun: 'JA', setId: 'M4', source: 'operator' },
      resolver,
      path
    );
    assert.equal(again.ok, false);
    assert.match(again.ok ? '' : again.reason, /permanent|cannot be retargeted/);
  });

  it('refuses a set id from the other print run, which is a different ID space entirely', () => {
    // EXPERIENCE.md rule 3: only 4 of 186 ids overlap between en and ja, so this is a real hazard
    // rather than a theoretical one — and an alias written wrong here cannot be migrated.
    const wrong = validateAlias({ fragment: 'Pitch Black', printRun: 'JA', setId: 'me05', source: 'operator' }, resolver, []);
    assert.equal(wrong.ok, false);
    assert.match(wrong.ok ? '' : wrong.reason, /separate ID space/);
  });

  it('refuses a fragment too short to be specific', () => {
    const tooShort = validateAlias({ fragment: 'ex', printRun: 'EN', setId: 'me05', source: 'operator' }, resolver, []);
    assert.equal(tooShort.ok, false);
    assert.match(tooShort.ok ? '' : tooShort.reason, /too short/);
  });

  it('starts empty, so an unconfigured install matches on evidence alone', () => {
    assert.deepEqual(readAliases(join(scratch, 'nothing-here.json')), []);
  });
});

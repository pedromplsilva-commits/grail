import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import type { RetailerProduct } from '../src/domain/types.ts';
import { collectionFor, sectionLabel } from '../src/feed/collection.ts';
import { AliasTable } from '../src/matching/aliases.ts';
import { classifyPrintRun } from '../src/matching/print-run.ts';
import { resolve } from '../src/matching/resolve.ts';
import { loadResolver } from '../src/reference/load.ts';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const read = <T,>(p: string): T => JSON.parse(readFileSync(join(root, p), 'utf8')) as T;

/**
 * Both stores are passed explicitly, and the second one is the easy thing to forget.
 *
 * `loadResolver` defaults user matches to `matchLookup()`, which reads the live `data/matches.json`
 * — so leaving it out made this suite depend on whatever anyone had filed from the app. One real
 * filing from the running app (a Mega Clefable tin put under Chaos Rising) turned the counts below
 * red while the matcher itself was untouched. The fixture is the only input these assertions are
 * entitled to see.
 */
const resolver = (aliases = new AliasTable()) => loadResolver(aliases, { get: () => undefined });

const product = (title: string): RetailerProduct => ({
  retailer: 'test',
  sku: 'x',
  url: 'https://example.test/x',
  title,
});

/**
 * The 26 live continente.pt SKUs measured by the 2026-09-29 spike, with their real JSON-LD titles.
 * This is the only honest test set we have: every other input is something we invented.
 */
const liveCatalogue = read<RetailerProduct[]>('test/fixtures/continente-live.json');

describe('rung 0 — print run classification', () => {
  it('classifies Portuguese Japanese-version marker', () => {
    assert.equal(classifyPrintRun('Pokémon - Cartas TCG Mega Brave - Versão Japonesa').printRun, 'JA');
  });

  it('defaults to EN when no marker is present', () => {
    assert.equal(classifyPrintRun('Pokémon - Cartas TCG - Chaos Rising Boosters').printRun, 'EN');
  });

  it('classifies all 12 Japanese SKUs in the live catalogue, and only those', () => {
    const ja = liveCatalogue.filter((p) => classifyPrintRun(p.title).printRun === 'JA');
    assert.equal(ja.length, 12);
  });
});

describe('tie-break 1 — containment beats length', () => {
  it('routes Glory of Team Rocket away from the 2000-era Team Rocket set', () => {
    // Japanese-version product, so rung 0 keeps it out of the English index entirely. This is the
    // false positive the spike found; it must not come back.
    const m = resolve(product('Pokémon - Cartas TCG Glory of Team Rocket - Versão Japonesa'), resolver());
    assert.equal(m.printRun, 'JA');
    assert.notEqual(m.setId, 'base5');
  });

  it('suppresses Team Rocket when an unmarked English title names Glory of Team Rocket', () => {
    // No `Versão Japonesa` marker, so rung 0 does not save us. `Glory of Team Rocket` is not in
    // TCGdex under any locale, so the English index sees only `Team Rocket` and would match it
    // confidently. The romanised-Japanese shadow table is what prevents that.
    const m = resolve(product('Pokémon TCG Glory of Team Rocket Booster'), resolver());
    assert.notEqual(m.setId, 'base5');
    assert.equal(m.confident, false);
  });
});

describe('tie-break 3 — a specific set beats its series eponymous set', () => {
  it('resolves Mega Evolution Perfect Order Blister to Perfect Order, not Mega Evolution', () => {
    const m = resolve(product('Pokémon - Cartas TCG Mega Evolution Perfect Order Blister'), resolver());
    assert.equal(m.setId, 'me03');
    assert.equal(m.setName, 'Perfect Order');
    assert.equal(m.confident, true);
  });

  it('still resolves the eponymous set when it is the only set named', () => {
    const m = resolve(product('Pokémon - Cartas TCG Booster Mega Evolution'), resolver());
    assert.equal(m.setId, 'me01');
    assert.equal(m.confident, true);
  });
});

describe('confidence', () => {
  it('withholds confidence when two unrelated sets both appear', () => {
    const m = resolve(product('Pokémon TCG Pitch Black and Chaos Rising Bundle'), resolver());
    assert.equal(m.confident, false);
    assert.match(m.ambiguity ?? '', /ambiguous between/);
  });

  it('reports a series-only title as unmatched, but keeps the series as a hint', () => {
    // McDonald's Collection is one of the 10 English series with no set of the same name, so
    // naming it names no set at all. The IA groups by set, and a series is not one.
    const m = resolve(product("Pokémon TCG McDonald's Collection Booster"), resolver());
    assert.equal(m.setId, null);
    assert.equal(m.seriesName, "McDonald's Collection");
    assert.match(m.ambiguity ?? '', /no set/);
  });

  it('matches the eponymous set when the title names only the series name', () => {
    // "Saqueta Mega Evolution" names set me01, which really is called Mega Evolution. Matching it
    // is correct, not a series fallback.
    const m = resolve(product('Pokémon - Cartas TCG Saqueta Mega Evolution Vários Modelos'), resolver());
    assert.equal(m.setId, 'me01');
    assert.equal(m.confident, true);
  });
});

describe('rung 2 — set code', () => {
  it('matches ME03 in a retailer title', () => {
    const m = resolve(product('Pokémon – Cartas TCG ME03 Sleeved Booster'), resolver());
    assert.equal(m.setId, 'me03');
    assert.equal(m.via, 'set-code');
  });
});

describe('rung 4 — aliases', () => {
  it('outranks title matching and is keyed on print run', () => {
    const aliases = new AliasTable([
      { fragment: 'mega clefable ex tin', printRun: 'EN', setId: 'me01', source: 'operator' },
    ]);
    const m = resolve(product('Pokémon - Cartas TCG Mega Clefable ex Tin'), resolver(aliases));
    assert.equal(m.via, 'alias');
    assert.equal(m.setId, 'me01');
  });

  it('does not apply an EN alias to a JA product', () => {
    const aliases = new AliasTable([
      { fragment: 'mega brave', printRun: 'EN', setId: 'me01', source: 'operator' },
    ]);
    const m = resolve(product('Pokémon - Cartas TCG Mega Brave - Versão Japonesa'), resolver(aliases));
    assert.notEqual(m.via, 'alias');
    assert.equal(m.printRun, 'JA');
  });
});

describe('feed grouping against the real live catalogue', () => {
  const sections = new Map<string, number>();
  for (const p of liveCatalogue) {
    const label = sectionLabel(collectionFor(resolve(p, resolver())));
    sections.set(label, (sections.get(label) ?? 0) + 1);
  }

  it('puts every Japanese product in the Japanese collection', () => {
    assert.equal(sections.get('Japanese'), 12);
  });

  it('keeps Unmatched to a short tail, not the feed', () => {
    const unmatched = sections.get('Unmatched') ?? 0;
    assert.ok(unmatched <= 3, `Unmatched was ${unmatched}, expected <= 3`);
    assert.ok(unmatched / liveCatalogue.length <= 0.12);
  });

  it('never files a Japanese product under Unmatched', () => {
    for (const p of liveCatalogue) {
      const m = resolve(p, resolver());
      if (m.printRun === 'JA') {
        assert.notEqual(sectionLabel(collectionFor(m)), 'Unmatched', p.title);
      }
    }
  });

  it('groups the English sets the spike measured', () => {
    assert.equal(sections.get('Pitch Black'), 5);
    assert.equal(sections.get('Chaos Rising'), 4);
  });
});

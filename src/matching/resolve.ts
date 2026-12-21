import type { MatchResult, RetailerProduct } from '../domain/types.ts';
import type { AliasTable } from './aliases.ts';
import type { UserMatch } from './matches.ts';
import { containsPhrase, normalise } from './normalise.ts';
import { classifyPrintRun } from './print-run.ts';
import type { IndexedSet, SetIndex } from './set-index.ts';

/**
 * The matching ladder from EXPERIENCE.md, in the order it actually runs.
 *
 *   rung 0  print run          always, first, independent of everything below
 *   rung 1  GTIN               certain
 *   rung 4  alias              certain — the operator already answered this question
 *   rung 4b user match         certain — somebody holding the box answered it
 *   rung 2  set name           certain only if the tie-breaks resolve to exactly one set
 *   rung 2  set code           certain
 *   rung 5  none               Unmatched, or the Japanese collection if print run is JA
 *
 * Aliases are consulted before title matching even though they are rung 4, because an alias is the
 * persisted result of a human decision and outranks any substring guess.
 *
 * **Rung 4b sits below 4 and above 2.** Below the alias because an operator working the confirm
 * queue has the whole catalogue in front of them and their decision is permanent, so it is the one
 * answer that should never be quietly overridden by a stranger. Above every title rung because the
 * person tapping is looking at the box, and a substring guess is not evidence against that.
 *
 * Rung 3 (vision) is not implemented. It produces proposals for the confirm queue, and there is
 * nothing to propose into yet.
 */

/** A set name found inside a title, before the tie-breaks run. */
type Candidate = { set: IndexedSet };

/**
 * Tie-break 1 — containment beats length.
 *
 * `Glory of Team Rocket - Versão Japonesa` contains both `Team Rocket` (base5, from 2000) and
 * `Glory of Team Rocket`. Sorting by string length is the obvious proxy and it happens to work
 * here, but it fails elsewhere (`Mega Evolution` is one character longer than `Perfect Order`), so
 * the rule is containment: if one candidate's name contains another's, the container wins.
 */
function dropContained(candidates: Candidate[]): Candidate[] {
  return candidates.filter(
    (c) => !candidates.some((other) => other !== c && containsPhrase(other.set.n, c.set.n))
  );
}

/**
 * Tie-break 3 — a specific set beats its own series' eponymous set.
 *
 * TCGdex names the opening set of a series after the series (10 of 21 English series do this), so
 * "Mega Evolution Perfect Order Blister" yields set `me01` (Mega Evolution) and set `me03`
 * (Perfect Order), both real sets in series `me`. Tie-break 2 cannot help — neither is a series.
 *
 * The title is naming the series for context and the set for identity. So when one candidate is the
 * eponymous set of a series and another is a different set in that same series, the specific set
 * wins. This rule was discovered while implementing against real TCGdex data, not during design.
 */
function dropEponymousWhenSpecificExists(candidates: Candidate[]): Candidate[] {
  return candidates.filter((c) => {
    if (!c.set.eponymous) return true;
    return !candidates.some(
      (other) => other !== c && other.set.seriesId === c.set.seriesId && !other.set.eponymous
    );
  });
}

/**
 * Tie-break 1b — a known set name that TCGdex cannot see still wins containment.
 *
 * Same rule as `dropContained`, but the container comes from the romanised-Japanese table rather
 * than from the index, because it does not exist in the index. Drops the candidate outright rather
 * than merely withholding confidence: we know the title names a different set, so offering this one
 * to the operator would be proposing a answer we already know is wrong.
 */
function dropShadowed(
  candidates: Candidate[],
  title: string,
  shadowNames: readonly string[]
): Candidate[] {
  const present = shadowNames.filter((n) => containsPhrase(title, n));
  if (present.length === 0) return candidates;
  return candidates.filter((c) => !present.some((n) => containsPhrase(n, c.set.n)));
}

function build(
  index: SetIndex,
  set: IndexedSet,
  printRun: MatchResult['printRun'],
  via: MatchResult['via'],
  confident: boolean,
  ambiguity?: string
): MatchResult {
  const series = index.seriesFor(set);
  return {
    printRun,
    setId: set.id,
    setName: set.name,
    seriesId: series?.id ?? null,
    seriesName: series?.name ?? null,
    via,
    confident,
    ...(ambiguity === undefined ? {} : { ambiguity }),
  };
}

export type Resolver = {
  /** Index per print run. JA is present but currently has no romanised names to match on. */
  indexes: Record<MatchResult['printRun'], SetIndex>;
  aliases: AliasTable;
  /**
   * Normalised romanised Japanese set names that TCGdex does not carry in any locale.
   *
   * These have no set id and cannot produce a match. They exist only to *suppress* a confident
   * English match: an English-language title naming `Glory of Team Rocket` must not resolve to the
   * 2000-era `Team Rocket`, and no amount of reasoning over the English index can know that,
   * because the longer name is not in it.
   *
   * Rung 0 catches this in every case observed so far, since every measured Japanese SKU carried a
   * `Versão Japonesa` marker. This is the guard for the case where a retailer omits the marker —
   * toysrus.pt's titles are entirely unsampled.
   */
  shadowNames: readonly string[];
  /**
   * Matches written from the app, by `${retailer}:${sku}`. See `src/matching/matches.ts`.
   *
   * Optional, and absent in most tests, because the ladder has to keep working with nothing but the
   * reference data — a user match is enrichment, never a dependency.
   *
   * Typed as a bare lookup rather than a `Map` so the long-running API can pass one that re-reads
   * the file when it changes. A `ReadonlyMap` here would silently freeze the feature at whatever
   * was on disk when the process started.
   */
  matches?: { get: (listing: string) => UserMatch | undefined };
};

export function resolve(product: RetailerProduct, r: Resolver): MatchResult {
  // Rung 0 — always first. Determines which reference index the rest of the ladder may consult,
  // which is what stops `Glory of Team Rocket` reaching the English set list at all.
  const { printRun } = classifyPrintRun(product.title);
  const index = r.indexes[printRun];
  const title = normalise(product.title);

  const unmatched = (ambiguity?: string): MatchResult => ({
    printRun,
    setId: null,
    setName: null,
    seriesId: null,
    seriesName: null,
    via: 'none',
    confident: false,
    ...(ambiguity === undefined ? {} : { ambiguity }),
  });

  // Rung 1 — GTIN. Certain when present. continente.pt does not publish one today.
  if (product.gtin) {
    const byGtin = r.aliases.findByGtin(product.gtin);
    if (byGtin && byGtin.printRun === printRun) {
      const set = index.setById(byGtin.setId);
      if (set) return build(index, set, printRun, 'gtin', true);
    }
  }

  // Rung 4 — a human already decided this. Outranks anything below.
  const alias = r.aliases.find(title, printRun);
  if (alias) {
    const set = index.setById(alias.setId);
    if (set) return build(index, set, printRun, 'alias', true);
  }

  // Rung 4b — somebody using the app said what this is. Only their own print run's index is
  // consulted: rung 0 reads the title and a user cannot overrule it, because "Versão Japonesa" on
  // the box is better evidence than a tap on an English set name.
  const match = r.matches?.get(`${product.retailer}:${product.sku}`);
  if (match && match.printRun === printRun) {
    const [primary, ...also] = match.setIds;
    const set = primary ? index.setById(primary) : undefined;
    if (set) {
      const known = also.filter((id) => index.setById(id));
      return {
        ...build(index, set, printRun, 'user', true),
        ...(known.length === 0 ? {} : { alsoSetIds: known }),
      };
    }
  }

  // Rung 2 — set name, with the three tie-breaks.
  let candidates: Candidate[] = index
    .allSets()
    .filter((set) => containsPhrase(title, set.n))
    .map((set) => ({ set }));

  if (candidates.length > 0) {
    candidates = dropContained(candidates);
    candidates = dropShadowed(candidates, title, r.shadowNames);
    // Tie-break 2 (a set beats a series) needs no code here: only sets ever enter `candidates`.
    // A series-only title produces zero candidates and falls through to the series check below.
    candidates = dropEponymousWhenSpecificExists(candidates);

    const [first, ...rest] = candidates;
    if (first && rest.length === 0) {
      return build(index, first.set, printRun, 'set-name', true);
    }
    if (first) {
      // Two or more sets survived and neither contains the other. Not confident — this is exactly
      // the case the spike showed produces confident wrongness, so it goes to the operator.
      const names = candidates.map((c) => c.set.name).join(', ');
      return build(index, first.set, printRun, 'set-name', false, `ambiguous between: ${names}`);
    }
  }

  // Rung 2 — set code, e.g. "ME03 Sleeved Booster".
  const byCode = index.codeSets().find((set) => containsPhrase(title, normalise(set.id)));
  if (byCode) return build(index, byCode, printRun, 'set-code', true);

  // Nothing named a set. If the title named a series, say so — it is a strong hint for the confirm
  // queue even though it is not a match, because the IA groups by set and a series is not one.
  const series = index.allSeries().find((s) => containsPhrase(title, s.n));
  if (series) {
    return { ...unmatched(`names series "${series.name}" but no set`), seriesId: series.id, seriesName: series.name };
  }

  return unmatched();
}

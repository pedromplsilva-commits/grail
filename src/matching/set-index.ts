import type { PrintRun, ReferenceData, ReferenceSeries, ReferenceSet } from '../domain/types.ts';
import { normalise } from './normalise.ts';

export type IndexedSet = ReferenceSet & {
  /** Normalised name, for comparison against normalised titles. */
  n: string;
  /** True when this set is named after its own series — see `set-index` note below. */
  eponymous: boolean;
};

export type IndexedSeries = ReferenceSeries & { n: string };

/**
 * Series that exist only inside a game client, dropped before anything else sees them.
 *
 * `tcgp` is Pokémon TCG Pocket: 15 sets, no sealed product, nothing a Portuguese shop can put on a
 * shelf. Every consumer of this index is asking a question about a physical box — what set is this
 * box from, which set may a person file it under, what collection does it belong to — so a digital
 * set is never a correct answer to any of them, and removing it here beats filtering at each call
 * site. It matters most in the match module: since a filing applies for everyone, one person
 * picking `Genetic Apex` for a real box would be wrong for every other user too.
 */
const DIGITAL_SERIES = new Set(['tcgp']);

/**
 * Reference data prepared for matching.
 *
 * The `eponymous` flag is the interesting part. TCGdex names the opening set of a series after the
 * series itself in 10 of 21 English series — `Mega Evolution` is both series `me` and set `me01`,
 * `Scarlet & Violet` is both series `sv` and set `sv01`, and so on. A retailer title like
 * "Mega Evolution Perfect Order Blister" therefore yields two *set* candidates, not a set and a
 * series, which is why "a set beats a series" alone cannot resolve it. See `resolve.ts`.
 */
export class SetIndex {
  readonly printRun: PrintRun;
  private readonly sets: IndexedSet[];
  private readonly series: IndexedSeries[];
  private readonly seriesById: Map<string, IndexedSeries>;
  private readonly setsById: Map<string, IndexedSet>;

  constructor(data: ReferenceData) {
    this.printRun = data.printRun;

    this.series = data.series
      .filter((s) => !DIGITAL_SERIES.has(s.id))
      .map((s) => ({ ...s, n: normalise(s.name) }));
    this.seriesById = new Map(this.series.map((s) => [s.id, s]));

    const seriesNameById = new Map(this.series.map((s) => [s.id, s.n]));
    this.sets = data.sets
      .filter((s) => !DIGITAL_SERIES.has(s.seriesId))
      .map((s) => {
        const n = normalise(s.name);
        return { ...s, n, eponymous: seriesNameById.get(s.seriesId) === n };
      });
    this.setsById = new Map(this.sets.map((s) => [s.id, s]));
  }

  /**
   * Sets whose name is too short or too generic to match on. A two-character set name would hit
   * inside half the catalogue; `noUncheckedIndexedAccess` aside, this is the real guard.
   */
  private matchable(s: IndexedSet): boolean {
    return s.n.length >= 4;
  }

  allSets(): readonly IndexedSet[] {
    return this.sets.filter((s) => this.matchable(s));
  }

  /**
   * Every set, including those `allSets` withholds from matching.
   *
   * `matchable` measures the *normalised* name, and `normalise` keeps only `[a-z0-9]` — so a
   * Japanese set named アビスアイ normalises to the empty string and is unmatchable by construction.
   * That is correct for matching: a Portuguese retailer title never contains katakana, so offering
   * these to the ladder could only produce noise.
   *
   * It is wrong for *listing*. 174 of the 186 Japanese sets are hidden this way, which silently
   * excluded almost every correct answer from the operator's confirm queue — the same mistake as
   * `allSeries` leaking into the collection filter. A human choosing from a list is not matching.
   */
  everySet(): readonly IndexedSet[] {
    return this.sets;
  }

  /** Series safe to match a retailer title against. `EX` and `Neo` would hit almost anything. */
  allSeries(): readonly IndexedSeries[] {
    return this.series.filter((s) => s.n.length >= 4);
  }

  /**
   * Every series, including the short-named ones `allSeries` withholds.
   *
   * The length guard above is a *matching* rule and must not leak into the *filter*: EXPERIENCE.md
   * Q17 fixes level 1 at all 21 English series, so that an empty series reads as "nothing in stock
   * right now" rather than "does not exist".
   */
  everySeries(): readonly IndexedSeries[] {
    return this.series;
  }

  setById(id: string): IndexedSet | undefined {
    return this.setsById.get(id);
  }

  seriesFor(set: IndexedSet): IndexedSeries | undefined {
    return this.seriesById.get(set.seriesId);
  }

  /** Set ids that look like a code a retailer would print in a title: `me03`, `sv01`, `swsh12`. */
  codeSets(): readonly IndexedSet[] {
    return this.sets.filter((s) => /^[a-z]{2,4}\d{1,3}$/.test(normalise(s.id).replace(/\s+/g, '')));
  }
}

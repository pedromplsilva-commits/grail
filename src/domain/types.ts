// Domain vocabulary. Mirrors EXPERIENCE.md terminology deliberately: where the spine says "set",
// this says `set`; where it says "print run", this says `printRun`.

/**
 * Which print run a product belongs to. Classified from the retailer title at rung 0, before any
 * set matching is attempted, so it is known even when the set is not.
 *
 * EXPERIENCE.md rule 1: print run is an attribute of the product, not a bucket it lives in.
 */
export type PrintRun = 'EN' | 'JA';

export type ReferenceSeries = {
  id: string;
  name: string;
  printRun: PrintRun;
};

export type ReferenceSet = {
  id: string;
  name: string;
  seriesId: string;
  printRun: PrintRun;
  /**
   * ISO date, absent when TCGdex does not publish one.
   *
   * The feed is ordered *newest release first* (EXPERIENCE.md, Information Architecture: "Pitch
   * Black sits above Chaos Rising because it released later"), and a series-level date cannot
   * express that — both are sets within the same series. So the ordering key has to be per set.
   */
  releaseDate?: string;
};

export type ReferenceData = {
  printRun: PrintRun;
  locale: string;
  fetchedAt: string;
  series: ReferenceSeries[];
  sets: ReferenceSet[];
};

/**
 * What we can say in English about a Japanese set. **Display only.**
 *
 * Two claims of very different strength, which is why they are one type rather than two maps: they
 * are read together or not at all, and the weaker one must never be shown without the hedge.
 *
 * `latin` is how the set's own name is written in Latin script — "Abyss Eye" for アビスアイ. Safe:
 * it renames nothing, it transliterates.
 *
 * `englishSetId` / `englishName` name a *different set* — the English release this Japanese one fed
 * into. That is an approximation and the UI owes it a `≈`: the relationship is many-to-one (Mega
 * Brave and Mega Symphonia both became Mega Evolution), Japanese sets get split and reprinted
 * across several English ones, and some have no English counterpart at all — those carry `null` and
 * the line is simply not drawn.
 *
 * Neither field may be read by `src/matching/`, and no Japanese product may be filed into an
 * English collection on the strength of `englishSetId` (operator decision 2026-10-06: Japanese sets
 * keep their own collection). See `src/reference/ja-romanised.json` for the provenance.
 */
export type JapaneseSetNames = {
  latin: string;
  englishSetId: string | null;
  englishName: string | null;
};

/**
 * An alias is a pair of print run plus set id, never a bare set id.
 *
 * EXPERIENCE.md rule 3: TCGdex's `ja` locale uses a separate ID space from `en` (only 4 of 186 ids
 * overlap), so `sv11b` under EN and `sv11b` under JA are not the same set. Keying an alias on the
 * set id alone would silently collide the day Japanese set names arrive, and aliases are permanent
 * by design — there is no migration path.
 */
export type Alias = {
  /** Normalised title fragment that identifies the product family. */
  fragment: string;
  printRun: PrintRun;
  setId: string;
  /** Who wrote it, so an automatic alias can be told from a human one later. */
  source: 'operator' | 'seed';
};

/** The rung of the matching ladder that produced a result. EXPERIENCE.md, Expansion Matching. */
export type MatchRung =
  | 'gtin' // rung 1
  | 'alias' // rung 4, written by operator confirmation
  | 'user' // rung 4b, written from the app by whoever was looking at the product
  | 'set-name' // rung 2
  | 'set-code' // rung 2
  | 'none'; // rung 5

export type MatchResult = {
  printRun: PrintRun;
  setId: string | null;
  setName: string | null;
  seriesId: string | null;
  seriesName: string | null;
  via: MatchRung;
  /**
   * Whether this result is safe to accept without operator confirmation.
   *
   * Rungs 1 and 4 are certain. Rung 2 is certain only when the tie-breaks resolved cleanly — the
   * spike found 2 confident-but-wrong matches in 12, and a wrong match nobody is asked to confirm
   * is worse than no match at all.
   */
  confident: boolean;
  /** Why confidence was withheld, when it was. Surfaced to the operator in the confirm queue. */
  ambiguity?: string;
  /**
   * Further sets this product also contains packs from, beyond `setId`.
   *
   * Only ever written by rung `user`: a blister that holds two sets' packs is a thing a person can
   * see on the box and no title-matching rung can infer. `setId` remains the single set the product
   * is *filed* under, so everything downstream that wants one answer still gets one; the feed reads
   * this to additionally show the card under the other sets, which is where its buyers look.
   */
  alsoSetIds?: string[];
};

/** A product as ingested from a retailer, before matching. */
export type RetailerProduct = {
  retailer: string;
  /** Retailer's own SKU. Not a GTIN — continente's JSON-LD `sku`/`mpn` is an internal id. */
  sku: string;
  url: string;
  title: string;
  gtin?: string;
  priceEur?: number;
  inStock?: boolean;
  imageUrl?: string;
};

/**
 * The outcome of looking at one product URL.
 *
 * `delisted` is a first-class outcome, not an error. Continente's Salesforce Commerce Cloud install
 * signals a removed SKU with a 302 to the homepage rather than a 404, and half the sitemap's TCG
 * URLs were already in that state when the spike ran. A delisted product has no stock state
 * (EXPERIENCE.md Q16) and must never be reported as out of stock.
 */
export type Fetched =
  | { state: 'live'; product: RetailerProduct }
  | { state: 'delisted'; url: string }
  | { state: 'no-product'; url: string; status: number };

/**
 * Where a product sits in the feed.
 *
 * Two levels, matching the filter: level 1 is a series (or the Japanese collection, which is
 * series-shaped by EXPERIENCE.md rule 2), level 2 is a set. `Unmatched` has neither.
 */
export type Collection =
  | { kind: 'set'; seriesId: string; seriesName: string; setId: string; setName: string }
  | { kind: 'japanese-unsorted' }
  | { kind: 'unmatched' };

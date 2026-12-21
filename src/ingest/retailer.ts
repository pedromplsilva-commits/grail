import type { Fetched } from '../domain/types.ts';

/**
 * One retailer the watcher knows how to read.
 *
 * v1 ships exactly one implementation (continente), but the brief names toysrus.pt as the second
 * and the 2026-09-30 evaluation of centroxogo.pt found a third whose JSON-LD `src/ingest/jsonld.ts`
 * already parses unmodified. The parts that differ between them are small and knowable: where the
 * sitemap lives, how a product URL is shaped, which slugs are worth fetching, and what a non-200
 * means. Everything downstream — matching, the feed, change detection, notifications — is keyed on
 * `retailer:sku` and never had a reason to care.
 *
 * So this is the whole seam. Adding a retailer is writing one of these and putting it in the array.
 */
export type Retailer = {
  /**
   * Stable key, and the `retailer` field on every product this produces.
   *
   * It is part of the snapshot key (`continente:8883705`) and of alias provenance, so it is
   * effectively permanent once a pass has run.
   */
  name: string;

  /**
   * Whether this retailer is the one that can fetch a given URL.
   *
   * The refresh pass reads URLs back out of the snapshot, where they are just strings; without this
   * it would hand every known URL to whichever retailer happened to be first and read the answers
   * through the wrong rules. Continente signals a delisting with a 302 that another store may use
   * for an ordinary redirect — the wrong reader does not fail loudly, it reports a product as gone.
   */
  owns: (url: string) => boolean;

  /** The expensive pass: walk the sitemap for URLs never seen before, then fetch everything. */
  discover: () => Promise<Fetched[]>;

  /** The cheap pass: fetch exactly these URLs. The caller guarantees all of them are `owns`ed. */
  refresh: (urls: readonly string[]) => Promise<Fetched[]>;

  /**
   * A cheap marker of "has the catalogue changed at all", or null when this retailer cannot say.
   *
   * The loop used to discover on a timer, every six hours, because discovery means downloading
   * ~17 MB of sitemap. That timer was the reason the 30th-anniversary launch was missed: the
   * products were listed and buyable, and the app did not look until they had sold out.
   *
   * The way out is not to pay 17 MB more often. It is to ask a question that costs nothing —
   * continente's sitemap index is 3.4 KB and carries `lastmod` — and only pay when the answer
   * changes. Optional, because a retailer with no such signal must fall back to the timer rather
   * than be presumed unchanged forever.
   */
  catalogueStamp?: () => Promise<string | null>;
};

import type { PrintRun } from '../domain/types.ts';
import { resolve } from '../matching/resolve.ts';
import type { Resolver } from '../matching/resolve.ts';
import type { ProductState, Snapshot } from '../watch/changes.ts';

/**
 * The confirm queue: every product the ladder could not settle on its own.
 *
 * EXPERIENCE.md's matching ladder ends at rung 5 with "Unmatched", and the spine's position is that
 * a wrong match nobody is asked to confirm is worse than no match at all. This is the asking.
 *
 * The queue **proposes and never asserts.** For a Japanese product the proposal is a list of
 * Japanese-script set names ordered by release date; the operator reads the katakana and decides.
 * `src/reference/ja-romanised.json` explains why the code must not do this itself: a romanised name
 * guessed against a Japanese-script set is exactly the mistake that cannot be undone.
 */

export type Candidate = {
  setId: string;
  setName: string;
  seriesName: string | null;
  releaseDate: string | null;
};

export type QueueItem = {
  key: string;
  title: string;
  /**
   * The crawl URL — the page to read, not an offer to buy.
   *
   * The operator opens this to classify a product the matcher could not, which is the same act the
   * crawler performs. The queue is an operator surface; nothing is bought from it.
   */
  url: string;
  retailer: string;
  printRun: PrintRun;
  /** Why this product is here, in the operator's terms. */
  reason: string;
  /** A series the title named without naming a set. A hint, not an answer. */
  seriesName: string | null;
  /** What the operator may choose from. Ordered most useful first, never ranked by confidence. */
  candidates: Candidate[];
};

/**
 * How many sets to offer for a product that matched nothing at all.
 *
 * The full Japanese index is 186 sets and the full English one 220; a list that long is not a
 * decision aid. Retail stock is new stock, so the recent end of the list is where the answer is —
 * but this is an ordering convenience for a human, not a claim about which set is right.
 */
const SUGGESTIONS = 12;

function describe(
  index: Resolver['indexes'][PrintRun],
  setId: string
): Candidate | null {
  const set = index.setById(setId);
  if (!set) return null;
  const series = index.seriesFor(set);
  return {
    setId: set.id,
    setName: set.name,
    seriesName: series?.name ?? null,
    releaseDate: set.releaseDate ?? null,
  };
}

/**
 * Recently released sets, newest first. Undated sets sort last rather than being given a date.
 *
 * Uses `everySet`, not `allSets`: the latter hides anything unmatchable, which is 174 of the 186
 * Japanese sets. The operator is choosing from a list, not matching a string.
 */
function recent(index: Resolver['indexes'][PrintRun]): Candidate[] {
  return [...index.everySet()]
    .map((set) => describe(index, set.id))
    .filter((c): c is Candidate => c !== null)
    .sort((a, b) => {
      if (a.releaseDate === b.releaseDate) return a.setName.localeCompare(b.setName);
      if (!a.releaseDate) return 1;
      if (!b.releaseDate) return -1;
      return b.releaseDate.localeCompare(a.releaseDate);
    })
    .slice(0, SUGGESTIONS);
}

export function buildQueue(snapshot: Snapshot, resolver: Resolver): QueueItem[] {
  const items: QueueItem[] = [];

  for (const state of Object.values(snapshot.products)) {
    // A delisted product is not worth an operator's attention: it is gone from the retailer, and
    // matching it would only file a card nobody can buy.
    if (state.stock === 'delisted') continue;

    const match = resolve(
      { retailer: state.retailer, sku: state.sku, url: state.url, title: state.title },
      resolver
    );
    if (match.confident) continue;

    const index = resolver.indexes[match.printRun];
    // An ambiguous match already named the sets it could not choose between; that shortlist is a
    // far better prompt than the generic recent-sets list, so prefer it when it exists.
    const tied = match.ambiguity?.startsWith('ambiguous between: ')
      ? match.ambiguity
          .slice('ambiguous between: '.length)
          .split(', ')
          .map((name) => index.allSets().find((s) => s.name === name)?.id)
          .filter((id): id is string => id !== undefined)
          .map((id) => describe(index, id))
          .filter((c): c is Candidate => c !== null)
      : [];

    items.push({
      key: `${state.retailer}:${state.sku}`,
      title: state.title,
      url: state.url,
      retailer: state.retailer,
      printRun: match.printRun,
      reason: match.ambiguity ?? (match.via === 'none' ? 'no set matched' : `unconfirmed ${match.via} match`),
      seriesName: match.seriesName,
      candidates: tied.length > 0 ? tied : recent(index),
    });
  }

  // Japanese first: it is the whole of the current backlog and the answers are mechanical for
  // anyone who reads katakana, so it is the cheapest queue to clear.
  return items.sort(
    (a, b) => Number(b.printRun === 'JA') - Number(a.printRun === 'JA') || a.title.localeCompare(b.title)
  );
}

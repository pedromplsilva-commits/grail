import type { Collection, MatchResult } from '../domain/types.ts';

/**
 * Where a product sits in the feed.
 *
 * EXPERIENCE.md rule 1: the Japanese collection is a *view over products whose print run is JA*,
 * not a container they were filed into. That is why this function derives the collection from the
 * match result every time rather than storing it — when romanised Japanese set names eventually
 * land, `setId` stops being null and these products move into their sets with no migration.
 *
 * A JA product never falls to Unmatched. Its print run is known even when its set is not, and
 * telling the user "we could not identify this" would be a lie.
 */
export function collectionFor(match: MatchResult): Collection {
  if (match.setId && match.setName && match.seriesId && match.seriesName && match.confident) {
    return {
      kind: 'set',
      seriesId: match.seriesId,
      seriesName: match.seriesName,
      setId: match.setId,
      setName: match.setName,
    };
  }

  if (match.printRun === 'JA') return { kind: 'japanese-unsorted' };

  return { kind: 'unmatched' };
}

/** Feed section label. The Japanese collection is a real collection and is never labelled as a failure. */
export function sectionLabel(collection: Collection): string {
  switch (collection.kind) {
    case 'set':
      return collection.setName;
    case 'japanese-unsorted':
      return 'Japanese';
    case 'unmatched':
      return 'Unmatched';
  }
}

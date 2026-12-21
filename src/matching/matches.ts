import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { PrintRun } from '../domain/types.ts';

/**
 * Matches written by people using the app, as opposed to the operator.
 *
 * **Why this is not an alias.** `src/operator/alias-store.ts` records a *fragment* — a phrase that
 * will capture every product whose title contains it, forever, with no migration path. That is the
 * right shape for an operator sitting with the confirm queue and the wrong shape entirely for a tap
 * on a product page: the tapper is answering about the box in front of them, not legislating over
 * every title that happens to share a word with it. So a user match names one listing, and it names
 * it by `retailer:sku`, which is the narrowest claim the data can express.
 *
 * **Replaceable, and deliberately so.** Aliases are permanent because an operator confirmation is
 * meant to be a decision of record. These are not: anyone can write one and it applies to everyone
 * (operator decision 2026-10-06), so the only safe version of that is one where a wrong answer can
 * be overwritten by a better one. Last write wins, per listing. The previous answer is not kept —
 * this is a current-state file, and an audit trail of strangers' guesses is not worth the bytes.
 *
 * **Why multiple set ids.** A blister or a bundle genuinely contains packs from more than one set,
 * and forcing that into a single answer would make the correct user wrong. The first id is the one
 * the product is *filed* under; the rest are real memberships and the feed shows the card under each
 * of them. See `buildFeed`.
 *
 * **Why the device id is stored.** Not to identify anyone — it cannot, see `src/watch/watchlist.ts`.
 * It is here so that if one install turns out to have been answering at random, its answers can be
 * found and removed as a batch rather than one at a time.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MATCHES_PATH = join(root, 'data', 'matches.json');

export type UserMatch = {
  /** `${retailer}:${sku}` — the listing, which is also an unmatched product's feed key. */
  listing: string;
  printRun: PrintRun;
  /** TCGdex set ids in the order they were chosen. Never empty; the first one files the product. */
  setIds: string[];
  device: string;
  at: string;
  /** The title as it read when the choice was made, so a later reader can judge the judgement. */
  observedTitle: string;
};

type MatchFile = { matches: UserMatch[] };

export function readMatches(path: string = MATCHES_PATH): UserMatch[] {
  try {
    return (JSON.parse(readFileSync(path, 'utf8')) as MatchFile).matches;
  } catch {
    // Absent, unreadable or malformed all mean the same thing to every caller: nobody has matched
    // anything. A crash here would take down the feed over a file that is pure enrichment.
    return [];
  }
}

/** The lookup `resolve()` wants: one current answer per listing. */
export function matchIndex(path: string = MATCHES_PATH): Map<string, UserMatch> {
  return new Map(readMatches(path).map((m) => [m.listing, m]));
}

/**
 * A lookup that notices the file changing underneath it.
 *
 * The API builds its resolver once at startup but answers `POST /api/matches/:key` for as long as
 * it runs, so a resolver holding a snapshot of this file would show the user their own match had
 * done nothing until somebody restarted the process. Re-reading per lookup would be correct and
 * would also re-parse the file once per product per request; the mtime check is what makes it one
 * parse per actual change.
 *
 * `mtimeMs` is a coarse clock on some filesystems, so two writes inside the same tick could be read
 * as one. That is survivable here — the next write, or the next restart, corrects it, and the data
 * is a browsing nicety rather than something anyone is counting on being current to the millisecond.
 */
export function matchLookup(path: string = MATCHES_PATH): { get: (listing: string) => UserMatch | undefined } {
  let index = new Map<string, UserMatch>();
  let seen: number | null = null;
  return {
    get(listing) {
      let stamp: number | null;
      try {
        stamp = statSync(path).mtimeMs;
      } catch {
        stamp = null; // No file yet. Nobody has matched anything, and that is a stable answer.
      }
      if (stamp !== seen) {
        seen = stamp;
        index = stamp === null ? new Map() : matchIndex(path);
      }
      return index.get(listing);
    },
  };
}

function writeMatches(matches: readonly UserMatch[], path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const note =
    'Set matches written from the app by whoever was looking at the product. Unlike data/aliases.json ' +
    'these are per-listing and replaceable: the newest entry for a listing is the one in force.';
  writeFileSync(path, `${JSON.stringify({ note, matches }, null, 2)}\n`);
}

export type MatchRejection = { ok: false; reason: string };
export type MatchAcceptance = { ok: true; match: UserMatch };

/**
 * How many sets one product may be said to contain.
 *
 * A real multi-set product is a blister or a bundle holding two or three. Six is already past
 * anything on the shelf, and the cap is here because this endpoint is open to anyone: without it,
 * one request can file one product into every section of the feed at once.
 */
export const MAX_SETS = 6;

/**
 * Records a match, replacing whatever that listing said before.
 *
 * Every set id is checked against the print run's own index before anything is written. EN and JA
 * use separate id spaces (EXPERIENCE.md rule 3), so an id that exists in the wrong one is not a
 * near miss — it names a different set, and accepting it would file the product under a real
 * section with real products that have nothing to do with it.
 */
export function putMatch(
  candidate: Omit<UserMatch, 'at'> & { at?: string },
  knownSet: (printRun: PrintRun, setId: string) => boolean,
  path: string = MATCHES_PATH
): MatchAcceptance | MatchRejection {
  // Order-preserving dedupe: the first pick decides where the product is filed, so the fix for a
  // repeated id must not be a `Set` round-trip that could reorder it.
  const setIds = candidate.setIds.filter((id, i) => candidate.setIds.indexOf(id) === i);
  if (setIds.length === 0) return { ok: false, reason: 'pick at least one set' };
  if (setIds.length > MAX_SETS) return { ok: false, reason: `a product cannot be in more than ${MAX_SETS} sets` };

  const unknown = setIds.find((id) => !knownSet(candidate.printRun, id));
  if (unknown !== undefined) {
    return { ok: false, reason: `no set "${unknown}" in the ${candidate.printRun} index` };
  }

  const match: UserMatch = { ...candidate, setIds, at: candidate.at ?? new Date().toISOString() };
  writeMatches([...readMatches(path).filter((m) => m.listing !== match.listing), match], path);
  return { ok: true, match };
}

/** Forgets what was said about one listing. Returns false when there was nothing to forget. */
export function clearMatch(listing: string, path: string = MATCHES_PATH): boolean {
  const matches = readMatches(path);
  const kept = matches.filter((m) => m.listing !== listing);
  if (kept.length === matches.length) return false;
  writeMatches(kept, path);
  return true;
}

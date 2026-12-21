import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Alias, PrintRun } from '../domain/types.ts';
import { normalise } from '../matching/normalise.ts';
import type { Resolver } from '../matching/resolve.ts';

/**
 * Persistence for rung 4 — the operator's answers.
 *
 * Until this existed the ladder had a rung nothing could ever write to: `AliasTable` was always
 * constructed empty, so a product in the confirm queue stayed there forever. 15 of the 26 live
 * products are in that state today, 12 of them Japanese.
 *
 * Aliases are permanent by design and have no migration path (EXPERIENCE.md rule 3), so everything
 * here is built to make the irreversible decision hard to get wrong rather than quick to make.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ALIASES_PATH = join(root, 'data', 'aliases.json');

/** An alias as written down: the decision, plus who made it and when. */
export type StoredAlias = Alias & {
  at: string;
  /** The product title the decision was made from, so a later reader can audit the judgement. */
  observedTitle?: string;
};

type AliasFile = { aliases: StoredAlias[] };

export function readAliases(path: string = ALIASES_PATH): StoredAlias[] {
  try {
    return (JSON.parse(readFileSync(path, 'utf8')) as AliasFile).aliases;
  } catch {
    return [];
  }
}

function writeAliases(aliases: readonly StoredAlias[], path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const note =
    'Operator match decisions (rung 4). Permanent by design: an alias is keyed on print run PLUS ' +
    'set id, and there is no migration path. Edit by hand only if you are certain.';
  writeFileSync(path, `${JSON.stringify({ note, aliases }, null, 2)}\n`);
}

export type Rejection = { ok: false; reason: string };
export type Acceptance = { ok: true; alias: StoredAlias };

/**
 * The shortest fragment worth trusting.
 *
 * A two-character fragment like `ex` appears in most of the catalogue, and because aliases outrank
 * every form of title matching it would permanently capture products it has nothing to do with.
 * Real set names are comfortably longer; the ones that are not can be written as a longer phrase.
 */
const MIN_FRAGMENT = 3;

/**
 * Checks a proposed alias against the reference data and the aliases already written.
 *
 * Deliberately refuses to retarget an existing fragment. Permanence is the whole contract: code
 * elsewhere may assume an alias never changes meaning, so a silent overwrite would be a bug that
 * surfaces months later as a mis-grouped set.
 */
export function validateAlias(
  candidate: Alias,
  resolver: Resolver,
  existing: readonly StoredAlias[] = readAliases()
): Acceptance | Rejection {
  const fragment = normalise(candidate.fragment);
  if (fragment.length < MIN_FRAGMENT) {
    return { ok: false, reason: `fragment "${candidate.fragment}" is too short to be specific` };
  }

  const index = resolver.indexes[candidate.printRun];
  const set = index.setById(candidate.setId);
  if (!set) {
    return {
      ok: false,
      reason: `no set "${candidate.setId}" in the ${candidate.printRun} index — note that EN and JA use separate ID spaces`,
    };
  }

  const clash = existing.find((a) => normalise(a.fragment) === fragment && a.printRun === candidate.printRun);
  if (clash) {
    return clash.setId === candidate.setId
      ? { ok: false, reason: `already recorded: "${fragment}" → ${clash.setId}` }
      : {
          ok: false,
          reason: `"${fragment}" already means ${clash.setId} under ${clash.printRun}; aliases are permanent and cannot be retargeted`,
        };
  }

  return { ok: true, alias: { ...candidate, fragment: candidate.fragment, at: new Date().toISOString() } };
}

/** Validates, then appends. Returns the rejection unchanged when the alias is not safe to write. */
export function appendAlias(
  candidate: Alias & { observedTitle?: string },
  resolver: Resolver,
  path: string = ALIASES_PATH
): Acceptance | Rejection {
  const existing = readAliases(path);
  const checked = validateAlias(candidate, resolver, existing);
  if (!checked.ok) return checked;

  const alias: StoredAlias = {
    ...checked.alias,
    ...(candidate.observedTitle === undefined ? {} : { observedTitle: candidate.observedTitle }),
  };
  writeAliases([...existing, alias], path);
  return { ok: true, alias };
}

/** Every alias recorded for a print run. Used to show the operator what is already decided. */
export function aliasesFor(printRun: PrintRun, path: string = ALIASES_PATH): StoredAlias[] {
  return readAliases(path).filter((a) => a.printRun === printRun);
}

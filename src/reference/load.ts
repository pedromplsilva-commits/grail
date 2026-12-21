import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { JapaneseSetNames, ReferenceData } from '../domain/types.ts';
import { AliasTable } from '../matching/aliases.ts';
import { matchLookup } from '../matching/matches.ts';
import { normalise } from '../matching/normalise.ts';
import type { Resolver } from '../matching/resolve.ts';
import { SetIndex } from '../matching/set-index.ts';
import { readAliases } from '../operator/alias-store.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = <T>(file: string): T => JSON.parse(readFileSync(join(here, file), 'utf8')) as T;

type RomanisedFile = { sets: Array<{ name: string; setId?: string; ja?: string; enSetId?: string }> };

/**
 * What the app can say in English about each Japanese set, by TCGdex JA set id. Display only — see
 * the `why-set-ids-now` and `why-en-set-ids` notes in `ja-romanised.json`; matching still goes by
 * name and must not read any of this.
 *
 * Two guards, and they fail differently on purpose:
 *
 * - An entry whose `ja` no longer equals the set's own Japanese name is dropped **entirely**. The
 *   table is hand-maintained against a reference snapshot that gets refetched, so the failure to
 *   guard against is TCGdex renaming or reusing an id and this file silently captioning the wrong
 *   set. Dropping costs a Japanese-only label; keeping would assert a lie.
 * - An `enSetId` that is not in the English index keeps the row and drops **only the counterpart**.
 *   A stale English id is a different and smaller failure than a stale Japanese one — the
 *   transliteration it sits next to is still correct — so it degrades to "no `≈` line" rather than
 *   taking the Latin name down with it.
 */
export function loadRomanised(): Map<string, JapaneseSetNames> {
  const index = new SetIndex(read<ReferenceData>('tcgdex-ja.json'));
  const english = new SetIndex(read<ReferenceData>('tcgdex-en.json'));
  const out = new Map<string, JapaneseSetNames>();
  for (const entry of read<RomanisedFile>('ja-romanised.json').sets) {
    if (!entry.setId) continue;
    if (index.setById(entry.setId)?.name !== entry.ja) continue;
    const counterpart = entry.enSetId ? english.setById(entry.enSetId) : undefined;
    out.set(entry.setId, {
      latin: entry.name,
      englishSetId: counterpart?.id ?? null,
      englishName: counterpart?.name ?? null,
    });
  }
  return out;
}

/**
 * Assembles the resolver from the checked-in reference snapshot.
 *
 * Aliases default to whatever the operator has confirmed on disk, and user matches to whatever the
 * app has written. Passing either explicitly is for tests, which must not depend on the state of a
 * real queue — and for `watch.ts`, where a resolver built once per process is correct because each
 * pass is short.
 */
export function loadResolver(
  aliases: AliasTable = new AliasTable(readAliases()),
  matches: Resolver['matches'] = matchLookup()
): Resolver {
  const romanised = read<RomanisedFile>('ja-romanised.json');
  return {
    indexes: {
      EN: new SetIndex(read<ReferenceData>('tcgdex-en.json')),
      JA: new SetIndex(read<ReferenceData>('tcgdex-ja.json')),
    },
    aliases,
    shadowNames: romanised.sets.map((s) => normalise(s.name)),
    matches,
  };
}

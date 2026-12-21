import type { Alias, PrintRun } from '../domain/types.ts';
import { containsPhrase, normalise } from './normalise.ts';

/**
 * Permanent record of operator match decisions.
 *
 * Every lookup is keyed on print run plus set id, never a bare set id (EXPERIENCE.md rule 3).
 * TCGdex's `ja` locale uses a separate ID space from `en` — only 4 of 186 ids overlap — so the same
 * string can name two different sets. Aliases are permanent by design and have no migration path,
 * so a collision here is unrecoverable rather than merely wrong.
 */
export class AliasTable {
  private readonly byPrintRun = new Map<PrintRun, Alias[]>();
  private readonly byGtin = new Map<string, Alias & { gtin: string }>();

  constructor(aliases: readonly Alias[] = []) {
    for (const a of aliases) this.add(a);
  }

  add(alias: Alias): void {
    const fragment = normalise(alias.fragment);
    const list = this.byPrintRun.get(alias.printRun) ?? [];
    list.push({ ...alias, fragment });
    // Longest fragment first: a more specific alias must win over a more general one.
    list.sort((a, b) => b.fragment.length - a.fragment.length);
    this.byPrintRun.set(alias.printRun, list);
  }

  addGtin(gtin: string, alias: Alias): void {
    this.byGtin.set(gtin, { ...alias, gtin, fragment: normalise(alias.fragment) });
  }

  /** `normalisedTitle` must already have been through `normalise`. */
  find(normalisedTitle: string, printRun: PrintRun): Alias | undefined {
    return this.byPrintRun
      .get(printRun)
      ?.find((a) => containsPhrase(normalisedTitle, a.fragment));
  }

  findByGtin(gtin: string): Alias | undefined {
    return this.byGtin.get(gtin);
  }

  size(): number {
    let n = 0;
    for (const list of this.byPrintRun.values()) n += list.length;
    return n;
  }
}

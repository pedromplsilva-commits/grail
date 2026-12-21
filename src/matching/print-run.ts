import type { PrintRun } from '../domain/types.ts';
import { containsPhrase, normalise } from './normalise.ts';

/**
 * Rung 0 — print-run classification.
 *
 * Runs before any set matching. Two reasons it has to be first (EXPERIENCE.md, Expansion Matching):
 *
 * 1. It is the only thing the app reliably knows about Japanese product. TCGdex has no romanised
 *    Japanese set names, so a JA product will usually fail set matching — but it must still land in
 *    the Japanese collection rather than Unmatched.
 * 2. It prevents a false positive. `Glory of Team Rocket - Versão Japonesa` matches the 2000-era
 *    English `Team Rocket` on a substring search. Routing on print run first means the English set
 *    index never sees it.
 */

/**
 * Markers that identify Japanese-version product in a retailer title.
 *
 * Measured against continente.pt, where every one of the 12 live Japanese SKUs used
 * "Versão Japonesa". The rest are defensive: other Portuguese retailers and English-language
 * listings use their own wording, and a missed marker is expensive — the product lands in the wrong
 * collection AND becomes eligible for an English false positive.
 */
const JA_MARKERS: readonly string[] = [
  'versao japonesa',
  'versao japones',
  'edicao japonesa',
  'japanese version',
  'japanese edition',
  'japones',
  'japanesa',
  'japanese',
  'jpn',
  'jp',
];

export type PrintRunClassification = {
  printRun: PrintRun;
  /** The marker that triggered a JA classification, for auditability. */
  marker?: string;
};

export function classifyPrintRun(title: string): PrintRunClassification {
  const normalised = normalise(title);
  for (const marker of JA_MARKERS) {
    if (containsPhrase(normalised, marker)) {
      return { printRun: 'JA', marker };
    }
  }
  return { printRun: 'EN' };
}

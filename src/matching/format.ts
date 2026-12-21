import { normalise } from './normalise.ts';

/**
 * What *kind* of sealed product a retailer title describes — booster, Elite Trainer Box, checklane
 * blister — independent of which set it belongs to.
 *
 * This is the second axis of identity. `resolve.ts` answers "which set is this?"; this answers
 * "which product within that set?". Together they make the canonical key that lets two retailers'
 * listings become one product carrying two offers.
 *
 * **Why this may be fuzzy when set matching may not.** `normalise.ts` rejects fuzzy matching, and
 * that rejection stands: a title matched to the wrong *set* is filed under an expansion it has
 * nothing to do with, and the spike found the failure mode is confident wrongness. Format matching
 * runs strictly inside an already-agreed set, so the blast radius is one set's worth of shelf, and
 * the worst case is showing two formats as one product rather than inventing a relationship across
 * the catalogue. The operator chose to merge aggressively and flag the guess (2026-10-06); `confident`
 * is how the guess gets flagged, and `uncertain` on the merged product is how the app shows it.
 *
 * Every pattern here is curated against titles actually observed on a Portuguese retailer. Nothing
 * is derived or guessed at — when a title carries no format word, the answer is `null`, and a
 * product with no format never merges with anything.
 */

export type Format = {
  /** Stable id. Part of the canonical product key, so changing one re-keys products. */
  id: string;
  /** Display name, used to build a canonical title when the retailer's own is unusable. */
  label: string;
  /**
   * False when the matching word is ambiguous enough that two titles sharing it might still be
   * different products. Bare "Pack" is the live example: on a Japanese listing it usually means a
   * booster pack, but it is also how multi-packs and promo bundles are written.
   */
  confident: boolean;
};

type Rule = { id: string; label: string; test: RegExp; confident?: false };

/**
 * Checklane is misspelt in the wild. `Pitch Black Ckecklane Blister` is continente.pt's own text,
 * not a transcription error, and a matcher that insists on the correct spelling splits one product
 * into two the moment a second shop spells it properly.
 */
const CHECKLANE = String.raw`(?:checklane|ckecklane|cheklane|checlane|check lane)`;

/**
 * Order is load-bearing: the first match wins, so every rule must appear before any rule whose
 * pattern it contains. `Premium Checklane Blister` has to reach `premium-checklane` before
 * `checklane` and before `blister`; `Pack 3 Blisters` has to reach `multi-blister` before either
 * `blister` or `pack`; `Booster Box` has to beat `booster`.
 */
const RULES: readonly Rule[] = [
  { id: 'etb', label: 'Elite Trainer Box', test: /\b(?:elite trainer box|etb)\b/ },
  { id: 'premium-checklane', label: 'Premium Checklane Blister', test: new RegExp(String.raw`\bpremium ${CHECKLANE}`) },
  { id: 'checklane', label: 'Checklane Blister', test: new RegExp(String.raw`\b${CHECKLANE}`) },
  { id: 'premium-collection', label: 'Premium Collection Box', test: /\bpremium collection\b/ },
  { id: 'booster-box', label: 'Booster Box', test: /\b(?:booster box|booster display|display box)\b/ },
  { id: 'build-battle', label: 'Build & Battle', test: /\bbuild battle\b/ },
  // "Pack 3 Blisters" (continente) and the "3 Pack Blister" / "Triple Pack" wordings other shops use.
  { id: 'multi-blister', label: 'Multi-Pack Blister', test: /\b(?:pack \d+ blister|\d+ pack blister|triple pack|pack de \d+)/ },
  { id: 'mini-tin', label: 'Mini Tin', test: /\bmini (?:tins?|latas?)\b/ },
  { id: 'tin', label: 'Tin', test: /\b(?:tins?|latas?)\b/ },
  { id: 'blister', label: 'Blister', test: /\bblisters?\b/ },
  { id: 'booster', label: 'Booster Pack', test: /\bboosters?\b/ },
  { id: 'collection', label: 'Collection Box', test: /\bcollection\b/ },
  // Last, and never confident. See `Format.confident`.
  { id: 'pack', label: 'Pack', test: /\bpacks?\b/, confident: false },
];

/**
 * The format a title describes, or `null` when it names none.
 *
 * `null` is a real answer and the safe one: `Pokémon - Cartas TCG Anciet Roar - Versão Japonesa`
 * says which set it is and nothing about what is in the box, so it stays its own product rather
 * than being merged into whatever else that set holds.
 */
export function formatOf(title: string): Format | null {
  const text = normalise(title);
  for (const rule of RULES) {
    if (rule.test.test(text)) {
      return { id: rule.id, label: rule.label, confident: rule.confident ?? true };
    }
  }
  return null;
}

/** Every format this module can produce. Exported for the tests and for operator tooling. */
export const FORMAT_IDS: readonly string[] = RULES.map((r) => r.id);

/**
 * The single normalisation used on both sides of every comparison.
 *
 * Accent-fold, lowercase, collapse everything that is not alphanumeric to a single space. Retailer
 * titles carry Portuguese accents, typographic dashes and inconsistent punctuation; TCGdex set
 * names carry ampersands and colons. Neither side is trustworthy raw.
 *
 * Deliberately NOT fuzzy. EXPERIENCE.md excludes fuzzy matching from the ladder in favour of strict
 * normalisation plus curated aliases — the prior art rejects it, and the spike showed the failure
 * mode is confident wrongness rather than missed matches.
 */
export function normalise(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Whether `needle` appears in `haystack` on a whole-token boundary, both already normalised. */
export function containsPhrase(haystack: string, needle: string): boolean {
  if (needle === '') return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

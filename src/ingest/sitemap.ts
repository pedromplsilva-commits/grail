/**
 * Sitemap reading.
 *
 * The spike settled this: continente.pt's robots.txt disallows `cgid`, `srule`, `prefn`/`prefv` and
 * `start=`, which is every parameter a category crawl would need, and it offers
 * `sitemap_index.xml` explicitly. The sitemap is therefore the only sanctioned discovery path.
 *
 * It is a *superset* of the catalogue, not the catalogue: 26 of the 52 TCG URLs it listed were
 * already dead (302 to the homepage). Discovery finds candidates; liveness is a separate step.
 */

/** Every `<loc>` in a sitemap index or a urlset — the element is the same in both. */
export function parseLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => decodeXml(m[1] ?? ''));
}

export function isSitemapIndex(xml: string): boolean {
  return /<sitemapindex[\s>]/.test(xml);
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Is this product about Pokémon at all?
 *
 * The card-ness test below is a loose OR and cannot stand on its own: `booster` also names a
 * L'Oréal shampoo and a child car seat, `blister` names insulating tape, and `cartas` names UNO,
 * Catan and a shelf of romance novels. Measured 2026-09-30 over continente's 107,211 product URLs,
 * dropping this gate takes the candidate list from 52 to 254 — 202 of them false positives.
 *
 * This also excludes the 8 non-Pokémon TCG products continente carries (Disney Lorcana, Panini
 * FIFA), which is correct: they are trading cards, but they are not this app's subject.
 */
export function isPokemon(title: string): boolean {
  return /\bpokemon\b|\bpokémon\b/i.test(title);
}

/**
 * Is this a trading-card product rather than a plush, puzzle or figure?
 *
 * Deliberately a loose OR: a false positive costs one wasted GET and is discarded when the title
 * matches no set, whereas a false negative is a product the app never learns exists. Applied to the
 * 199 Pokémon URLs in continente's sitemap this admits 52, rejecting lunchboxes, Funko figures,
 * LEGO, puzzles, backpacks and activity books.
 *
 * Only meaningful in combination with `isPokemon` — see above.
 */
export function isTcgProduct(title: string): boolean {
  return /\btcg\b|\bcartas\b|booster|blister|elite trainer|\betb\b/i.test(title);
}

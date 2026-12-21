import type { Fetched } from '../domain/types.ts';
import type { Http } from './http.ts';
import { parseProduct } from './jsonld.ts';
import type { Retailer } from './retailer.ts';
import { isPokemon, isSitemapIndex, isTcgProduct, parseLocs } from './sitemap.ts';

export const RETAILER = 'continente';
const SITEMAP_INDEX = 'https://www.continente.pt/sitemap_index.xml';

/** Every product page continente serves, and nothing else it serves. */
const PRODUCT_URL = /^https:\/\/www\.continente\.pt\/produto\//;

/**
 * Child sitemaps that carry no product URL the `-product` files do not already carry.
 *
 * Measured 2026-09-30 across all 19 children: continente publishes each block of products twice,
 * once as `-product` and once as `-image` — the same 20,000 `<loc>` entries, the second copy
 * annotated with image tags. The six `-image` files are 56 MB of the 78 MB index and contribute
 * exactly zero URLs of their own. The category, refinement, content and folder sitemaps contain no
 * `/produto/` URL at all.
 */
const NON_PRODUCT_SITEMAP = /-(image|category|categoryRefinements|content|folder)\.xml$/;

/**
 * Every distinct product URL continente publishes, walking the index into its child sitemaps.
 *
 * Deduplicated. The skip list above is an optimisation and could go stale if continente
 * reorganises its sitemaps; the `Set` is the correctness guarantee, and it holds regardless.
 */
export async function discoverUrls(http: Http): Promise<string[]> {
  const index = await http.get(SITEMAP_INDEX);
  const children = isSitemapIndex(index.body) ? parseLocs(index.body) : [SITEMAP_INDEX];

  const urls = new Set<string>();
  for (const child of children) {
    if (NON_PRODUCT_SITEMAP.test(child)) continue;
    const res = await http.get(child);
    for (const url of parseLocs(res.body)) urls.add(url);
  }
  return [...urls];
}

/**
 * The slug of a continente product URL, as a stand-in for its title.
 *
 * Measured against the real JSON-LD `name` on all 26 live pages: **zero drift**. That is what makes
 * `tcgCandidates` safe — a product can be classified as TCG-or-not from the URL alone, before it is
 * fetched, so 107,139 sitemap URLs cost 107,139 string operations rather than 107,139 requests.
 *
 * That property is continente's, not a general one. Measured on centroxogo.pt 2026-09-30, the same
 * product's slug reads `pokemon-tcg-pitch-black-booster-1-envelope` where its JSON-LD name reads
 * `Pokémon TCG Pitch Black 1 Saqueta Ingles Julho 26` — so a retailer added later must earn this
 * shortcut on its own evidence, or skip it and fetch. Which is affordable: centroxogo publishes
 * 6,342 product URLs to continente's 107,211.
 */
export function slugTitle(url: string): string {
  const path = url.split('/produto/')[1];
  if (path === undefined) return '';
  return decodeURIComponent(path).replace(/-\d+\.html$/, '').replace(/-/g, ' ');
}

/**
 * Narrows the sitemap to Pokémon trading-card candidates from the URL slug alone.
 *
 * Both gates are load-bearing: 107,211 product URLs → 199 Pokémon → 52 cards. Dropping `isPokemon`
 * admits shampoo, tape and card games that are not this app's subject, and quintuples the cost of
 * every crawl.
 */
export function tcgCandidates(urls: string[]): string[] {
  return urls.filter((u) => {
    if (!PRODUCT_URL.test(u)) return false;
    const title = slugTitle(u);
    return isPokemon(title) && isTcgProduct(title);
  });
}

/** One request. A 3xx is a delisting, a 200 carries the page, anything else is an unknown. */
export async function fetchProduct(http: Http, url: string): Promise<Fetched> {
  const page = await http.getManual(url);
  if (page.status >= 300 && page.status < 400) return { state: 'delisted', url };
  if (page.status !== 200) return { state: 'no-product', url, status: page.status };

  const product = parseProduct(page.body, url, RETAILER);
  if (!product) return { state: 'no-product', url, status: page.status };
  return { state: 'live', product };
}

/**
 * Fetches a known set of product URLs. The cheap pass — no sitemap, no discovery.
 *
 * A product whose request throws is reported as `no-product` with status 0 rather than aborting
 * the pass. Observed for real: one transient `fetch failed` part-way through a crawl used to throw
 * away the 51 products that had already succeeded. `applyCrawl` leaves an unreached product's
 * previous state untouched, so skipping one is honest — absence of evidence, not a delisting.
 */
export async function refresh(http: Http, urls: readonly string[]): Promise<Fetched[]> {
  const out: Fetched[] = [];
  for (const url of urls) {
    try {
      out.push(await fetchProduct(http, url));
    } catch {
      out.push({ state: 'no-product', url, status: 0 });
    }
  }
  return out;
}

/**
 * The expensive pass: walk the sitemap to find URLs we have never seen, then fetch everything.
 *
 * The index fans out to 19 children, of which the six `-product` files (~17 MB) are the ones worth
 * reading. Nothing about a new listing is urgent enough to pay that every ten minutes, which is
 * why discovery and refresh are separate cadences.
 */
export async function crawl(http: Http): Promise<Fetched[]> {
  return refresh(http, tcgCandidates(await discoverUrls(http)));
}

/**
 * The newest `lastmod` in the sitemap index — a 3.4 KB answer to "is there anything new to find".
 *
 * Every child carries the same timestamp, because continente regenerates the whole sitemap at
 * once rather than per file. That makes it useless for deciding *which* child to re-read, and
 * perfect for deciding *whether* to read any of them: one small request stands in for 17 MB.
 *
 * Measured 2026-10-26: index 3,419 bytes, 20 children, all stamped `2026-10-26T16:00:03+00:00`.
 *
 * Returns null rather than throwing. A sitemap that fails to parse must leave the caller on its
 * timer, which still discovers — guessing "unchanged" from a bad read would mean never looking
 * again, which is the failure this whole mechanism exists to prevent.
 */
export async function catalogueStamp(http: Http): Promise<string | null> {
  try {
    const index = await http.get(SITEMAP_INDEX);
    const stamps = [...index.body.matchAll(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/g)].map((m) => m[1] ?? '');
    if (stamps.length === 0) return null;
    return stamps.reduce((newest, s) => (s > newest ? s : newest));
  } catch {
    return null;
  }
}

/** Continente as the watch loop consumes it. */
export function continente(http: Http): Retailer {
  return {
    name: RETAILER,
    owns: (url) => PRODUCT_URL.test(url),
    discover: () => crawl(http),
    refresh: (urls) => refresh(http, urls),
    catalogueStamp: () => catalogueStamp(http),
  };
}

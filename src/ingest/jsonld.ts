import type { RetailerProduct } from '../domain/types.ts';

/**
 * Product extraction from schema.org JSON-LD.
 *
 * The spike's decisive finding: continente.pt ships a complete `Product` block on every one of the
 * 26 live pages — name, sku, price and availability at 26/26. Restock detection therefore needs a
 * plain GET and a regex, not a headless browser. That is the difference between a cron job and
 * infrastructure.
 */

type Offer = { price?: unknown; availability?: unknown; priceCurrency?: unknown };
type Node = {
  '@type'?: unknown;
  name?: unknown;
  sku?: unknown;
  gtin13?: unknown;
  image?: unknown;
  offers?: unknown;
};

/** Every `<script type="application/ld+json">` payload in the page, parsed, bad ones skipped. */
function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  for (const m of html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    try {
      out.push(JSON.parse(m[1] ?? ''));
    } catch {
      // A malformed block is not an error worth failing the page over — a retailer template glitch
      // in an unrelated block must not cost us the product.
    }
  }
  return out;
}

/** Walks arrays and `@graph` wrappers so the shape of the page template does not matter. */
function* flatten(value: unknown): Generator<Node> {
  if (Array.isArray(value)) {
    for (const v of value) yield* flatten(v);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  const node = value as Node & { '@graph'?: unknown };
  if (node['@graph'] !== undefined) yield* flatten(node['@graph']);
  yield node;
}

function isProduct(node: Node): boolean {
  const t = node['@type'];
  return typeof t === 'string' ? t === 'Product' : Array.isArray(t) && t.includes('Product');
}

function firstOffer(offers: unknown): Offer | undefined {
  for (const o of flatten(offers)) {
    const offer = o as Offer;
    if (offer.price !== undefined || offer.availability !== undefined) return offer;
  }
  return undefined;
}

/** `https://schema.org/InStock` → true, `OutOfStock` → false, anything else → undefined. */
function stockFrom(availability: unknown): boolean | undefined {
  if (typeof availability !== 'string') return undefined;
  const token = availability.split('/').pop() ?? '';
  if (token === 'InStock' || token === 'LimitedAvailability') return true;
  if (token === 'OutOfStock' || token === 'SoldOut' || token === 'Discontinued') return false;
  return undefined;
}

function firstString(value: unknown): string | undefined {
  if (typeof value === 'string' && value !== '') return value;
  if (Array.isArray(value)) {
    for (const v of value) {
      const s = firstString(v);
      if (s !== undefined) return s;
    }
  }
  return undefined;
}

function numberFrom(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Returns null when the page carries no Product block. The caller treats that as "not a product
 * page", not as an outage — a retailer that stops emitting JSON-LD is a change we want to notice
 * loudly rather than paper over with a scraper fallback.
 */
export function parseProduct(html: string, url: string, retailer: string): RetailerProduct | null {
  for (const block of jsonLdBlocks(html)) {
    for (const node of flatten(block)) {
      if (!isProduct(node)) continue;
      const title = firstString(node.name);
      if (title === undefined) continue;

      const offer = firstOffer(node.offers);
      const sku = firstString(node.sku);
      const gtin = firstString(node.gtin13);
      const price = numberFrom(offer?.price);
      const inStock = stockFrom(offer?.availability);
      const imageUrl = firstString(node.image);

      return {
        retailer,
        sku: sku ?? url,
        url,
        title,
        ...(gtin === undefined ? {} : { gtin }),
        ...(price === undefined ? {} : { priceEur: price }),
        ...(inStock === undefined ? {} : { inStock }),
        ...(imageUrl === undefined ? {} : { imageUrl }),
      };
    }
  }
  return null;
}

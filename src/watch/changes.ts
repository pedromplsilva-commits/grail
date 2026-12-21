import type { Fetched, RetailerProduct } from '../domain/types.ts';

/**
 * Change detection: turn one crawl into events — **a product is newly listed**, **a product is back
 * in stock**, **a price moved** — by comparing against the previous crawl.
 *
 * Two rules from the spines constrain what may be emitted:
 *
 *   - *Alerts fire for purchasable items only* (brief). A new listing that is already sold out is
 *     recorded, never alerted.
 *   - *Out of stock is visible for browsing, never alerted on* (EXPERIENCE.md, State Patterns).
 *     Going out of stock changes the feed; it does not wake anybody.
 *
 * **This file used to say price is deliberately not an event**, on the grounds that the price chip
 * is display only and price tracking is out of scope. The watch button (operator decision
 * 2026-10-06) narrows that rule rather than repealing it: there is still no price history, no chart
 * and no comparison anywhere in the product. What exists now is a single edge — *the price of a
 * thing you asked to be told about changed* — reported to the handful of people who asked and to
 * nobody else. The thing the old rule was protecting against was a price feed nobody requested
 * waking everybody up, and watch-filtered dispatch is what makes that impossible.
 */

/**
 * What the last crawl saw.
 *
 * `delisted` is distinct from `out-of-stock` on purpose (EXPERIENCE.md Q16): a product that left
 * the catalogue has no stock state, and half of continente's sitemap was in exactly this condition
 * when the spike ran. `unknown` is the honest answer when a page parsed but published no
 * availability — rare (0 of 26 measured), and never treated as a stock claim in either direction.
 */
export type Stock = 'in-stock' | 'out-of-stock' | 'unknown' | 'delisted';

export type ProductState = {
  retailer: string;
  sku: string;
  url: string;
  title: string;
  stock: Stock;
  priceEur?: number;
  imageUrl?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  /**
   * When this listing was first seen not buyable, cleared the moment it is buyable again.
   *
   * `lastSeenAt` cannot answer this — it moves on every crawl whatever the stock says — and the feed
   * needs the answer, because a set is only shown while something in it is buyable *or recently was*
   * (EXPERIENCE.md, § Stock Visibility). Set on the in-stock → out-of-stock edge and on a cold read
   * that finds a listing already sold out, so a product the watcher met mid-drought still ages out
   * rather than sitting in the feed forever.
   */
  outOfStockSince?: string;
};

/** Keyed by `retailer:sku`, because a SKU is only unique within its retailer. */
export type Snapshot = {
  takenAt: string;
  products: Record<string, ProductState>;
};

export type ChangeEvent =
  /**
   * Alertable when `purchasable`. A SKU this watcher has never recorded before.
   *
   * This is also how *"a new retailer has the product in stock"* reaches a watcher. A second shop
   * listing a box we already track is, at this layer, simply a `retailer:sku` never seen before —
   * nobody could have watched it in advance, which is exactly why watches are keyed by product and
   * resolved at dispatch.
   */
  | { kind: 'new-listing'; key: string; state: ProductState; purchasable: boolean }
  /** Always alertable. A known SKU that was not buyable and now is. */
  | { kind: 'restock'; key: string; state: ProductState; from: Stock }
  /**
   * Alertable, but only ever to someone who asked for this product's updates — never to a
   * notify-when-available watcher, for whom a cheaper unbuyable box is not news.
   *
   * Emitted only while the listing is in stock. A price edited on a sold-out page is bookkeeping,
   * and reporting it would mean waking someone over a number they cannot act on.
   */
  | { kind: 'price-change'; key: string; state: ProductState; from: number; to: number }
  /** Never alertable. Feed state only. */
  | { kind: 'sold-out'; key: string; state: ProductState }
  /** Never alertable. The product left the catalogue; it did not sell out. */
  | { kind: 'delisted'; key: string; state: ProductState };

export const keyOf = (p: { retailer: string; sku: string }): string => `${p.retailer}:${p.sku}`;

export const emptySnapshot = (takenAt: string): Snapshot => ({ takenAt, products: {} });

/**
 * Only these can reach a push notification. Everything else is a feed update.
 *
 * *Can*, not *will*: since the watch button this is the first of two gates, and the second one —
 * did anybody ask for this product — is in `src/notify/dispatch.ts`. An event passing here is a
 * thing worth telling the right person about, not a thing worth telling everybody about.
 */
export function isAlertable(event: ChangeEvent): boolean {
  if (event.kind === 'restock' || event.kind === 'price-change') return true;
  return event.kind === 'new-listing' && event.purchasable;
}

/**
 * Whether this event may reach a notify-when-available watcher, who asked one narrow question.
 *
 * A restock answers it. So does a *new* listing that is already buyable — a shop they were not
 * watching now has the box in stock, which is the same news arriving by a different door. A price
 * move does not, and that is the whole reason the two kinds exist separately.
 */
export function answersAvailability(event: ChangeEvent): boolean {
  return event.kind === 'restock' || (event.kind === 'new-listing' && event.purchasable);
}

function stockOf(product: RetailerProduct): Stock {
  if (product.inStock === undefined) return 'unknown';
  return product.inStock ? 'in-stock' : 'out-of-stock';
}

/**
 * Folds a crawl into the previous snapshot.
 *
 * Pass `null` for `previous` on the very first run: the snapshot is seeded and **no events are
 * emitted**. Without that, cold start would announce the entire catalogue as new listings — 26
 * notifications at once, on a product whose whole promise is that a notification means something.
 *
 * A URL the crawl did not reach at all (network failure, unexpected status) leaves its previous
 * state untouched. Absence of evidence is not a delisting.
 */
export function applyCrawl(
  previous: Snapshot | null,
  fetched: readonly Fetched[],
  now: string
): { snapshot: Snapshot; events: ChangeEvent[] } {
  const cold = previous === null;
  const products: Record<string, ProductState> = { ...(previous?.products ?? {}) };
  const events: ChangeEvent[] = [];

  const byUrl = new Map<string, ProductState>();
  for (const state of Object.values(products)) byUrl.set(state.url, state);

  for (const result of fetched) {
    if (result.state === 'no-product') continue;

    if (result.state === 'delisted') {
      const before = byUrl.get(result.url);
      if (!before || before.stock === 'delisted') continue;
      const state: ProductState = { ...before, stock: 'delisted', lastSeenAt: now };
      products[keyOf(state)] = state;
      if (!cold) events.push({ kind: 'delisted', key: keyOf(state), state });
      continue;
    }

    const product = result.product;
    const key = keyOf(product);
    const before = products[key];
    const stock = stockOf(product);

    // Started on the first reading that says out-of-stock, carried while it stays that way, dropped
    // on the way back in. `unknown` carries the existing stamp rather than starting one: a page that
    // published no availability is a gap in our reading, not evidence the product sold out.
    const outOfStockSince =
      stock === 'in-stock' ? undefined
      : stock === 'out-of-stock' ? (before?.outOfStockSince ?? now)
      : before?.outOfStockSince;

    const state: ProductState = {
      retailer: product.retailer,
      sku: product.sku,
      url: product.url,
      title: product.title,
      stock,
      ...(product.priceEur === undefined ? {} : { priceEur: product.priceEur }),
      ...(product.imageUrl === undefined ? {} : { imageUrl: product.imageUrl }),
      firstSeenAt: before?.firstSeenAt ?? now,
      lastSeenAt: now,
      ...(outOfStockSince === undefined ? {} : { outOfStockSince }),
    };
    products[key] = state;
    if (cold) continue;

    if (!before) {
      events.push({ kind: 'new-listing', key, state, purchasable: stock === 'in-stock' });
    } else if (stock === 'in-stock' && (before.stock === 'out-of-stock' || before.stock === 'delisted')) {
      // Only from a state we positively knew was not buyable. `unknown` -> `in-stock` is a gap in
      // our own reading, not a restock, and claiming otherwise would cry wolf.
      events.push({ kind: 'restock', key, state, from: before.stock });
    } else if (stock === 'out-of-stock' && before.stock === 'in-stock') {
      events.push({ kind: 'sold-out', key, state });
    } else if (
      stock === 'in-stock' &&
      before.stock === 'in-stock' &&
      before.priceEur !== undefined &&
      state.priceEur !== undefined &&
      before.priceEur !== state.priceEur
    ) {
      // Both prices must be known. A page that stopped publishing a price, or started, is a change
      // in what the shop tells us rather than a change in what it charges, and "now 69,99 €, was
      // nothing" is not a sentence worth a notification.
      //
      // Deliberately after the stock branches and not alongside them: a restock that also repriced
      // is a restock. Reporting both would be two notifications about one event, and the one that
      // matters is the one that says you can buy it again.
      events.push({ kind: 'price-change', key, state, from: before.priceEur, to: state.priceEur });
    }
  }

  return { snapshot: { takenAt: now, products }, events };
}

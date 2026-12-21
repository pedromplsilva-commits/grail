/**
 * Formatting shared by the feed, the sheet and product detail, so a price or a freshness stamp
 * cannot read one way on a card and another way on the screen it opens.
 */

import type { FeedItem, StoredEvent } from './api';

/** The window in which an event still earns a loud card. Past it, the product is just a product. */
export const LOUD_WINDOW_MS = 24 * 60 * 60 * 1000;

const EURO = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const SET_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const euro = (value: number) => EURO.format(value);
export const setDate = (iso: string | null) => (iso ? SET_DATE.format(new Date(iso)) : 'Undated');

export const RETAILERS: Record<string, string> = { continente: 'Continente', toysrus: 'Toys R Us' };
export const retailerName = (id: string) => RETAILERS[id] ?? id;

/**
 * How many shops, never which (operator decision 2026-10-06).
 *
 * The card used to name the retailer when only one had it. It no longer does: the feed answers
 * *what exists and can I get it*, and a shop name there is either noise or — once a second retailer
 * lands — a recommendation, which is a thing this app does not make. The names live on the detail
 * screen, next to the prices, where choosing between them is actually informed.
 *
 * In stock, the count is the shops you can **buy from right now**, which is not the same as the
 * shops that carry it: a product listed by three and held by one is "In 1 shop", and saying "3"
 * there would be a lie at the only moment the number matters. Out of stock, every offer is out by
 * definition, so the count is simply how many carry it and the status line above says the rest.
 */
export function shopCount(item: FeedItem): string {
  const buyable = item.offers.filter((o) => o.stock === 'in-stock').length;
  const n = buyable > 0 ? buyable : item.offers.length;
  return `${buyable > 0 ? 'In' : 'At'} ${n} ${n === 1 ? 'shop' : 'shops'}`;
}

/**
 * Coarse freshness: "40s", "14 min", "3 h", "2 d".
 *
 * Deliberately not "just now" or "moments ago". EXPERIENCE.md treats staleness as information the
 * user needs in order to judge whether a restock is still worth acting on, and vague words are
 * exactly the ones that hide it. The seconds branch exists because the spine's own example of the
 * rule is "checked 40s ago" — under a minute, "0 min" would read as the clock being broken.
 */
export function since(iso: string, now: number): string {
  const ms = now - Date.parse(iso);
  const seconds = Math.max(Math.floor(ms / 1000), 0);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

export type Loud = { kind: 'new' | 'back'; at: string } | null;

/**
 * The event keys that belong to a product.
 *
 * Events are keyed `retailer:sku`, because a change happens to one shop's listing. A product may
 * hold several of those, and its own key is a different shape entirely (`printRun:setId:format`).
 * Everything in this module that reads the event log goes through here, so the two key spaces
 * cannot drift apart silently — which is exactly what they did when products first merged.
 */
export const offerKeys = (item: FeedItem): string[] => item.offers.map((o) => `${o.retailer}:${o.sku}`);

/**
 * Whether a product still carries a loud state, given the newest event for any of its listings.
 *
 * Only `new-listing` and `restock` go loud. `sold-out` and `delisted` are demotions and the card
 * shows those through the out-of-stock treatment instead — colour encodes stock state and nothing
 * else, per DESIGN.md.
 *
 * Across a merged product the newest event wins. One shop restocking is the product being back,
 * whatever the others are doing, and that is the same rule the derived stock field follows.
 */
export function loudState(keys: readonly string[], latest: Map<string, StoredEvent>, now: number): Loud {
  let event: StoredEvent | undefined;
  for (const key of keys) {
    const candidate = latest.get(key);
    if (candidate && (!event || candidate.at > event.at)) event = candidate;
  }
  if (!event) return null;
  if (now - Date.parse(event.at) > LOUD_WINDOW_MS) return null;
  if (event.kind === 'new-listing') return { kind: 'new', at: event.at };
  if (event.kind === 'restock') return { kind: 'back', at: event.at };
  return null;
}

/**
 * How a product that is gone got that way: when the watcher spotted it, and when it went.
 *
 * EXPERIENCE.md's "Sold out on arrival" is the user tapping a live alert and arriving too late, and
 * the honest version of that story needs both ends of it — a bare "out of stock" cannot say "about
 * four minutes after we spotted it". Null when the events do not tell that story, in which case the
 * screen says only what it knows rather than inventing a duration.
 *
 * Gated to the loud window for the same reason the cards are: a product that sold out three days
 * ago is not an arrival, it is just out of stock, and narrating it would be the app making drama
 * out of ordinary browsing.
 */
export type Gone = { soldOutAt: string; spottedAt: string } | null;

export function goneStory(keys: readonly string[], events: StoredEvent[], now: number): Gone {
  // `readEvents()` returns newest first, so the first match on each pass is the most recent.
  const mine = events.filter((e) => keys.includes(e.key));
  const soldOut = mine.find((e) => e.kind === 'sold-out' || e.kind === 'delisted');
  if (!soldOut || now - Date.parse(soldOut.at) > LOUD_WINDOW_MS) return null;
  const spotted = mine.find(
    (e) => e.at < soldOut.at && (e.kind === 'new-listing' || e.kind === 'restock')
  );
  if (!spotted) return null;
  return { soldOutAt: soldOut.at, spottedAt: spotted.at };
}

/** Newest event per product key. `readEvents()` returns newest first, so the first win stands. */
export function latestByKey(events: StoredEvent[]): Map<string, StoredEvent> {
  const latest = new Map<string, StoredEvent>();
  for (const event of events) if (!latest.has(event.key)) latest.set(event.key, event);
  return latest;
}

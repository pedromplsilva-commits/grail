/**
 * The API client.
 *
 * The server is the same `src/api/server.ts` the web prototype talks to, so there is one source of
 * feed truth and the app adds no derived state of its own.
 *
 * `buyUrl` arrives as data and is never fetched here. Nothing in this module may prefetch, HEAD,
 * resolve or follow it: the retailers we read are small shops that have not asked for our traffic,
 * and a client that touched every product link would multiply our load on them by the number of
 * installs. See `openBuyUrl` in `src/buy.ts` for the only place it is opened.
 *
 * The writes at the bottom send the install's id in `x-device-id`, never in the URL — the server
 * logs every URL it answers, and an id that identifies one handset does not belong in a log.
 */

import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { deviceId } from './device';
import { serverUrl } from './server';

export type Stock = 'in-stock' | 'out-of-stock' | 'unknown' | 'delisted';

/** English or Japanese. An attribute of the product, never a bucket — EXPERIENCE.md rule 1. */
export type PrintRun = 'EN' | 'JA';

/** One shop's listing of a product. The retailer list on the detail page is these. */
export type Offer = {
  retailer: string;
  sku: string;
  /** The shop's own words. Shown under the retailer name when they differ from the product title. */
  title: string;
  buyUrl: string;
  stock: Stock;
  priceEur?: number;
  imageUrl?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  outOfStockSince?: string;
};

/**
 * A product — one physical box, with every shop that has it.
 *
 * Deliberately carries no `buyUrl` of its own. A card that merges two shops has no single page to
 * open, and choosing one for the user would be choosing where they spend their money.
 */
export type FeedItem = {
  key: string;
  title: string;
  stock: Stock;
  /** The cheapest offer you can actually buy from. */
  priceEur?: number;
  imageUrl?: string;
  formatId: string | null;
  formatLabel: string | null;
  /** The listings were merged on an ambiguous format word. The retailer list says so. */
  uncertain: boolean;
  offers: Offer[];
  printRun: PrintRun;
  setId: string | null;
  setName: string | null;
  seriesId: string | null;
  seriesName: string | null;
  confident: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  outOfStockSince?: string;
};

export type FeedSection = {
  id: string;
  label: string;
  /** Latin-script name for a Japanese set; null for everything else. The header leads with it. */
  latinName: string | null;
  /**
   * The English set this Japanese one became. An approximation — always render it behind a `≈`,
   * never as this section's name. Null when there is no counterpart, and the line is not drawn.
   */
  englishName: string | null;
  kind: 'set' | 'japanese-unsorted' | 'unmatched';
  printRun: string;
  seriesId: string | null;
  seriesName: string | null;
  releaseDate: string | null;
  items: FeedItem[];
};

export type Feed = { takenAt: string; sections: FeedSection[] };

export type CollectionRow = {
  id: string;
  label: string;
  kind: 'series' | 'japanese-unsorted' | 'unmatched';
  count: number;
  sets: Array<{
    id: string;
    label: string;
    latinName: string | null;
    count: number;
    releaseDate: string | null;
  }>;
};

export type StoredEvent = {
  at: string;
  key: string;
  kind: 'new-listing' | 'restock' | 'price-change' | 'sold-out' | 'delisted';
};

/**
 * What a person asked to hear about.
 *
 * `updates` is the Watch button: back in stock, a new shop has it, the price moved. `restock` is
 * Notify-when-available, offered while nothing is buyable: one answer to one question, no price
 * traffic. `updates` contains `restock`, so a restock reaches both.
 */
export type WatchKind = 'updates' | 'restock';

export type Watch = {
  key: string;
  kind: WatchKind;
  at: string;
  /** The product as the feed has it today, or null once it has aged off the shelf. */
  item: FeedItem | null;
};

/**
 * Where the API lives.
 *
 * A phone cannot reach `localhost`, so in development the host is taken from the Metro bundler's
 * own address — whatever machine served the JS is by definition reachable from this device and is
 * the machine running the API. That removes the hardcoded LAN IP that breaks on every network
 * change. `EXPO_PUBLIC_API_URL` overrides it when the two are not the same host.
 *
 * A build with no Metro to ask has to fall back, and the right fallback differs by platform. A
 * static web export is opened in a browser on the machine serving it, so `localhost` is usually
 * right. On a phone `localhost` is the phone itself: every request fails with a connection error
 * that reads like the server being down rather than the app being misconfigured. There is no
 * address worth guessing there — this project runs its API on the operator's own machine — so the
 * native build fails at the first call with a message that names the fix.
 */
async function baseUrl(): Promise<string> {
  // Checked first, and it is the only one a person can change without a rebuild. See
  // `src/server.ts` for why that matters more than it sounds.
  const stored = await serverUrl();
  if (stored) return stored;
  const override = process.env['EXPO_PUBLIC_API_URL'];
  if (override) return override.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host) return `http://${host}:4317`;
  if (Platform.OS === 'web') return 'http://localhost:4317';
  throw new Error(
    'No server address. Open Preferences and enter the address shown in the watcher window ' +
      'on the Mac, for example http://192.168.1.10:4317.'
  );
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${await baseUrl()}${path}`);
  if (!response.ok) throw new Error(`${path} responded ${response.status}`);
  return (await response.json()) as T;
}

async function write<T>(method: 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${await baseUrl()}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-device-id': await deviceId() },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    // The server's own words. Every 400 it returns names the field it needed, which is more useful
    // on screen than "request failed".
    const reason = ((await response.json().catch(() => ({}))) as { error?: string }).error;
    throw new Error(reason ?? `${path} responded ${response.status}`);
  }
  return (await response.json()) as T;
}

/** A set as the match module lists it. `latinName` is set for Japanese sets only. */
export type SetOption = {
  id: string;
  name: string;
  latinName: string | null;
  seriesName: string | null;
  releaseDate: string | null;
};

export const fetchFeed = () => get<Feed>('/api/feed');
export const fetchSets = (printRun: 'EN' | 'JA') =>
  get<{ printRun: string; sets: SetOption[] }>(`/api/sets?printRun=${printRun}`);
export const fetchProduct = (key: string) =>
  get<{
    product: FeedItem;
    /** When the watcher last looked. Detail may not assert stock without it. */
    takenAt: string;
    section: Pick<FeedSection, 'id' | 'label' | 'latinName' | 'englishName'>;
  }>(`/api/products/${encodeURIComponent(key)}`);
export const fetchCollections = () => get<{ collections: CollectionRow[] }>('/api/collections');
export const fetchEvents = () => get<{ events: StoredEvent[] }>('/api/events?limit=500');

/**
 * This install's watch list.
 *
 * A `get` cannot be used: the device id travels as a header, so even the read goes through
 * `write`. `GET` with a header is not a write — the verb here is just the one the route expects.
 */
export async function fetchWatches(): Promise<{ watches: Watch[] }> {
  const response = await fetch(`${await baseUrl()}/api/watches`, {
    headers: { 'x-device-id': await deviceId() },
  });
  if (!response.ok) throw new Error(`/api/watches responded ${response.status}`);
  return (await response.json()) as { watches: Watch[] };
}

export const setWatch = (key: string, kind: WatchKind) =>
  write<{ ok: true }>('PUT', `/api/watches/${encodeURIComponent(key)}`, { kind });

export const clearWatch = (key: string) =>
  write<{ ok: true }>('DELETE', `/api/watches/${encodeURIComponent(key)}`);

/**
 * Tell the server where to reach this install.
 *
 * Called whenever a token exists, not once — a token can rotate, and the server upserts on the
 * device id, so re-registering the same one costs a request and changes nothing.
 */
export const registerPushToken = (token: string) =>
  write<{ ok: true }>('POST', '/api/devices', { token });

/**
 * Whether this install hears about products appearing at a shop for the first time.
 *
 * Not a watch, and deliberately not stored with them: a watch names a box, and a first sighting is
 * the one alert about a box nobody has seen. It hangs off the push registration instead, so the
 * server answers 409 — not 404 — while this install has no token to deliver to.
 */
export async function fetchArrivals(): Promise<{ arrivals: boolean }> {
  // Raw fetch for the same reason as `fetchWatches`: the device id is a header, so the read
  // cannot go through `get`, and `write` only speaks the mutating verbs.
  const response = await fetch(`${await baseUrl()}/api/arrivals`, {
    headers: { 'x-device-id': await deviceId() },
  });
  if (!response.ok) throw new Error(`/api/arrivals responded ${response.status}`);
  return (await response.json()) as { arrivals: boolean };
}

export const setArrivals = (on: boolean) =>
  write<{ arrivals: boolean }>('PUT', '/api/arrivals', { on });

/**
 * Says which set or sets a listing belongs to, for everyone.
 *
 * `listing` is `retailer:sku`, which for an unmatched product is also its feed key — the only
 * products this is offered on. The print run is not sent: the server reads it off the title, where
 * it cannot be got wrong by a tap, and an English set id written against a Japanese product would
 * name a different set entirely.
 *
 * The reply's `key` is the product's **new** key. Filing a product renames it, so the screen the
 * user is standing on is addressed by a key that is about to stop existing.
 */
export const matchProduct = (listing: string, setIds: string[]) =>
  write<{ ok: true; printRun: string; key: string }>(
    'POST',
    `/api/matches/${encodeURIComponent(listing)}`,
    { setIds }
  );

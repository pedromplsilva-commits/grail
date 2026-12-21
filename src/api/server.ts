import { createServer as createHttpServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';

import type { JapaneseSetNames, PrintRun } from '../domain/types.ts';
import { buildCollections, buildFeed, productKeyOf } from '../feed/feed.ts';
import type { Feed } from '../feed/feed.ts';
import { classifyPrintRun } from '../matching/print-run.ts';
import type { Resolver } from '../matching/resolve.ts';
import { buildQueue } from '../operator/queue.ts';
import { isAlertable } from '../watch/changes.ts';
import type { Snapshot } from '../watch/changes.ts';
import type { StoredEvent } from '../watch/store.ts';
import { isDeviceId } from '../watch/watchlist.ts';
import type { Watch, WatchKind } from '../watch/watchlist.ts';
import { readStatic } from './static.ts';

/**
 * The API the iOS client talks to.
 *
 * **This header used to say "Read-only, on purpose", and that is now history** (operator decision
 * 2026-10-06). Everything it *serves* is still derived from the snapshot the watch pass writes, but
 * the watch button and the match module are both things a person does, so there are now three
 * writes: register this install, watch this product, and match this product to a collection. The
 * old property was real and worth having; it was not worth telling the user that choosing what they
 * get notified about requires a command line.
 *
 * **What was kept from the read-only era, because it was never really about writes:**
 *
 * - *No session, no account, no cookie.* A write carries an `x-device-id` header the app generates
 *   once per install. It is not an identity and is not treated as one — see `src/watch/watchlist.ts`.
 * - *The device id never goes in a URL.* It is a header precisely so it stays out of the query
 *   string, out of `console.log` below, and out of any proxy's access log on the way here.
 * - *The irreversible decision is still only the operator's.* The match endpoint does not write an
 *   alias — aliases are permanent and capture every title containing a fragment. It writes a
 *   per-listing record that the next answer replaces. See `src/matching/matches.ts`.
 *
 * **There is still deliberately no redirect or click-through endpoint.** A `/go/:key` that 302s to
 * the retailer would put this server in the middle of every purchase, logging which user went to
 * buy what. We take no commission and have no reason to know. The API returns each offer's `buyUrl`
 * as data and the app opens it in the system browser.
 *
 * A *product* carries no URL at all — only its offers do. A card that merges two shops has no
 * single page to open, and which shop to buy from is the user's choice to make on the detail view,
 * not ours to make for them by picking a default.
 */

export type ApiDeps = {
  /** Re-read per request so a watch pass that lands mid-session is picked up without a restart. */
  readSnapshot: () => Snapshot | null;
  readEvents: () => StoredEvent[];
  resolver: Resolver;
  /**
   * What the app can say in English about each Japanese set, by set id — display only, and separate
   * from `resolver` because matching must not be able to reach it. Omitted, Japanese sections render
   * in Japanese alone, which is what the app did before these names existed.
   */
  romanised?: ReadonlyMap<string, JapaneseSetNames>;
  /**
   * Where the writes land. Injected so a test can exercise the write routes without touching the
   * operator's real register, and so this module keeps knowing nothing about the filesystem.
   */
  store?: WatchStore;
};

/** The write side, as a handful of functions rather than a database. */
export type WatchStore = {
  list: (device: string) => Watch[];
  set: (device: string, key: string, kind: WatchKind, at: string) => Watch;
  clear: (device: string, key: string) => boolean;
  register: (token: string, device: string, at: string) => boolean;
  /**
   * Files a listing under one or more sets, for everyone, from the next feed build on.
   *
   * Returns the rejection's own words rather than a boolean: every refusal here names a set id or
   * a count, and "could not match" would throw that away at the one moment the caller could act
   * on it.
   */
  match: (listing: string, printRun: PrintRun, setIds: string[], device: string, title: string) =>
    | { ok: true }
    | { ok: false; reason: string };
  /**
   * Turn first-sighting alerts on or off for this install.
   *
   * False means the install has no push registration yet, which is a different answer from "it
   * failed" — the preference has nowhere to be delivered until the handset registers a token.
   */
  setArrivals: (device: string, on: boolean) => boolean;
  arrivals: (device: string) => boolean;
};

export type ApiRequest = {
  method: string;
  /** The raw request URL, path and query together. */
  url: string;
  /** Parsed JSON body. `undefined` on a read, and on a write whose body would not parse. */
  body?: unknown;
  /**
   * Which install is calling, from `x-device-id`.
   *
   * A header, never a query parameter: the line this module logs is the URL, and an id that
   * identifies one person's handset has no business in a log file or a proxy's history.
   */
  device?: string;
};

type Reply = { status: number; body: unknown };

const notFound = (resource: string): Reply => ({ status: 404, body: { error: `no such ${resource}` } });
const badRequest = (reason: string): Reply => ({ status: 400, body: { error: reason } });

/** Empty rather than an error: a client that opens before the first crawl should see an empty feed. */
const EMPTY_FEED: Feed = { takenAt: new Date(0).toISOString(), sections: [] };

const isKind = (value: unknown): value is WatchKind => value === 'updates' || value === 'restock';

/** Routing and response shaping, separated from the socket so it can be tested without one. */
export function handle(request: ApiRequest, deps: ApiDeps): Reply {
  const { method, url, device } = request;
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  const snapshot = deps.readSnapshot();

  if (pathname === '/health') {
    return {
      status: 200,
      body: {
        ok: true,
        lastCrawl: snapshot?.takenAt ?? null,
        products: Object.keys(snapshot?.products ?? {}).length,
      },
    };
  }

  const feed = snapshot ? buildFeed(snapshot, deps.resolver, deps.romanised) : EMPTY_FEED;

  if (pathname === '/api/feed') {
    const only = searchParams.get('collection');
    const sections = only ? feed.sections.filter((s) => s.id === only || s.seriesId === only) : feed.sections;
    if (only && sections.length === 0) return notFound('collection');
    return { status: 200, body: { takenAt: feed.takenAt, sections } };
  }

  if (pathname === '/api/collections') {
    return { status: 200, body: { takenAt: feed.takenAt, collections: buildCollections(feed, deps.resolver) } };
  }

  if (pathname.startsWith('/api/products/')) {
    const key = decodeURIComponent(pathname.slice('/api/products/'.length));
    for (const section of feed.sections) {
      const item = section.items.find((i) => i.key === key);
      if (item) {
        // `takenAt` travels with the product because EXPERIENCE.md forbids the detail view from
        // asserting stock without saying when the watcher last looked. A client that had to ask a
        // second endpoint for the timestamp could render the assertion and the freshness out of
        // step, which is the one thing the rule exists to prevent.
        return {
          status: 200,
          body: {
            product: item,
            takenAt: feed.takenAt,
            // The detail screen names the collection in its bar, so it needs the same three names
            // the feed header has — otherwise a Japanese product is identified in カタカナ on the
            // one screen that exists to confirm you are looking at the right box.
            section: {
              id: section.id,
              label: section.label,
              latinName: section.latinName,
              englishName: section.englishName,
            },
          },
        };
      }
    }
    return notFound('product');
  }

  if (pathname === '/api/queue') {
    // Read-only, like everything else here. The decision itself is written by `npm run confirm`,
    // which keeps the irreversible act off the network and in front of a human.
    const items = snapshot ? buildQueue(snapshot, deps.resolver) : [];
    return { status: 200, body: { takenAt: feed.takenAt, pending: items.length, items } };
  }

  // The list the match module offers. `everySet` rather than `allSets`: the length guard on the
  // latter is a *matching* rule and hides 174 of the 186 Japanese sets, which would mean a person
  // trying to file a Japanese product could not find the set they are holding.
  if (pathname === '/api/sets') {
    const printRun: PrintRun = searchParams.get('printRun') === 'JA' ? 'JA' : 'EN';
    const index = deps.resolver.indexes[printRun];
    const query = (searchParams.get('q') ?? '').trim().toLowerCase();
    const sets = index
      .everySet()
      .map((set) => {
        const names = printRun === 'JA' ? deps.romanised?.get(set.id) : undefined;
        return {
          id: set.id,
          name: set.name,
          // A Japanese set searched for by a Latin-script name needs that name both to match
          // against and to render — カタカナ is unsearchable on a Portuguese keyboard.
          latinName: names?.latin ?? null,
          seriesName: index.seriesFor(set)?.name ?? null,
          releaseDate: set.releaseDate ?? null,
        };
      })
      .filter(
        (set) =>
          query === '' ||
          set.id.toLowerCase().includes(query) ||
          set.name.toLowerCase().includes(query) ||
          (set.latinName?.toLowerCase().includes(query) ?? false)
      )
      // Newest first, undated last. Whoever is matching is almost always looking at something on a
      // shelf today, and the alternative — alphabetical over 180-odd sets — buries that.
      .sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '') || a.name.localeCompare(b.name));
    return { status: 200, body: { printRun, sets } };
  }

  if (pathname === '/api/events') {
    const since = searchParams.get('since');
    const alertableOnly = searchParams.get('alertable') === 'true';
    let events = deps.readEvents();
    if (since) events = events.filter((e) => e.at > since);
    if (alertableOnly) events = events.filter(isAlertable);
    const limit = Number(searchParams.get('limit') ?? 100);
    return { status: 200, body: { events: events.slice(0, Number.isFinite(limit) ? limit : 100) } };
  }

  // Everything below writes, or reads one install's own state. All of it needs to know who is
  // asking, and none of it will guess: a missing or malformed id is a 400, never a silent write
  // into a shared bucket that every anonymous caller would then be subscribed to.
  if (
    pathname === '/api/devices' ||
    pathname === '/api/arrivals' ||
    pathname === '/api/watches' ||
    pathname.startsWith('/api/watches/') ||
    pathname.startsWith('/api/matches/')
  ) {
    const { store } = deps;
    if (!store) return { status: 503, body: { error: 'this server has no write store configured' } };
    if (device === undefined || !isDeviceId(device)) return badRequest('missing or malformed x-device-id');

    const at = new Date().toISOString();

    if (pathname.startsWith('/api/matches/')) {
      if (method !== 'POST') return badRequest(`${method} not allowed on a match`);
      const listing = decodeURIComponent(pathname.slice('/api/matches/'.length));
      // The listing must exist in the snapshot. Not politeness: this writes a row that changes the
      // feed for everybody, and without the check a caller could invent listing keys and leave
      // records that no crawl will ever read or clean up.
      const state = snapshot?.products[listing];
      if (!state) return notFound('listing');
      const setIds = (request.body as { setIds?: unknown } | undefined)?.setIds;
      if (!Array.isArray(setIds) || !setIds.every((id) => typeof id === 'string')) {
        return badRequest('body needs setIds, an array of set ids');
      }
      // Print run comes from the title, never from the request. Rung 0 reads "Versão Japonesa" off
      // the box; letting a caller assert otherwise would let an English set id be written against a
      // Japanese product, where the same id means a different set entirely.
      const printRun = classifyPrintRun(state.title).printRun;
      const result = store.match(listing, printRun, setIds as string[], device, state.title);
      if (!result.ok) return badRequest(result.reason);
      // The product's key is derived from its match, so filing it *renames* it: `continente:123`
      // becomes `EN:me05:booster`. The caller is looking at a screen addressed by the old key and
      // has no way to work out the new one, so it is answered here rather than left to 404.
      return { status: 200, body: { ok: true, printRun, key: productKeyOf(state, deps.resolver) } };
    }

    if (pathname === '/api/devices') {
      if (method !== 'POST') return badRequest(`${method} not allowed on /api/devices`);
      const token = (request.body as { token?: unknown } | undefined)?.token;
      if (typeof token !== 'string') return badRequest('body needs a token');
      // The only rejection is a token that is not an Expo push token at all. Re-registering the
      // same one is the normal case — the app has no way to know whether it already did.
      return store.register(token, device, at)
        ? { status: 200, body: { ok: true } }
        : badRequest('not an Expo push token');
    }

    if (pathname === '/api/arrivals') {
      if (method === 'GET') return { status: 200, body: { arrivals: store.arrivals(device) } };
      if (method !== 'PUT') return badRequest(`${method} not allowed on /api/arrivals`);
      const on = (request.body as { on?: unknown } | undefined)?.on;
      if (typeof on !== 'boolean') return badRequest('body needs on, a boolean');
      // A 409 rather than a 404: the install is real, it simply has no push token yet, and the
      // app can act on that by registering. A 404 would read as "no such endpoint".
      return store.setArrivals(device, on)
        ? { status: 200, body: { arrivals: on } }
        : { status: 409, body: { error: 'this install has no push registration yet' } };
    }

    if (pathname === '/api/watches') {
      if (method !== 'GET') return badRequest(`${method} not allowed on /api/watches`);
      // Resolved against the feed so "Your watched products" can draw real cards rather than a list
      // of keys. `item: null` is kept rather than dropped: a product that aged out of the feed is
      // still watched, and silently losing the row would read as the watch having been forgotten.
      const items = new Map(feed.sections.flatMap((s) => s.items.map((i) => [i.key, i] as const)));
      const watches = store.list(device).map((w) => ({ ...w, item: items.get(w.key) ?? null }));
      return { status: 200, body: { takenAt: feed.takenAt, watches } };
    }

    const key = decodeURIComponent(pathname.slice('/api/watches/'.length));
    if (key === '') return badRequest('no product key');

    if (method === 'DELETE') {
      return { status: 200, body: { ok: true, removed: store.clear(device, key) } };
    }

    if (method === 'PUT') {
      const kind = (request.body as { kind?: unknown } | undefined)?.kind;
      if (!isKind(kind)) return badRequest('kind must be "updates" or "restock"');
      // Not checked against the feed on purpose. A product that is out of stock everywhere is
      // exactly the one someone wants to be told about, and `visible()` will eventually drop it
      // from the feed — refusing the write then would mean the watch button stops working at the
      // precise moment it matters most.
      return { status: 200, body: { ok: true, watch: store.set(device, key, kind, at) } };
    }

    return badRequest(`${method} not allowed on a watch`);
  }

  return notFound('route');
}

export function createServer(deps: ApiDeps): Server {
  return createHttpServer((req, res) => {
    void serve(req, res, deps);
  });
}

/**
 * The native app is not a browser and never sends an Origin, but the Expo web target is served by
 * Metro on its own port, so without these the same code fails only there.
 *
 * A wildcard origin was honest while this was a read API. It is *still* honest, narrowly: the only
 * thing a write can touch is the watch list of whoever holds the device id, and a cross-origin page
 * does not hold one — the app keeps it in its own storage, and this server never sets a cookie, so
 * there is no ambient credential a browser would attach on that page's behalf. What a wildcard does
 * now allow is an anonymous caller writing against a device id they invented, which is a thing they
 * could do with curl regardless. Accounts are what change this answer, not a narrower origin list.
 */
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, PUT, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, x-device-id',
  'access-control-max-age': '86400',
};

/** Caps what a single request can make this process hold. Every real body here is well under 1 KB. */
const MAX_BODY = 64 * 1024;

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new Error('request body too large');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    // Left undefined rather than thrown: the route knows which field it needed and can say so,
    // which is a better 400 than "unexpected token".
    return undefined;
  }
}

async function serve(req: IncomingMessage, res: ServerResponse, deps: ApiDeps): Promise<void> {
  const url = req.url ?? '/';
  const method = req.method ?? 'GET';
  const { pathname } = new URL(url, 'http://localhost');

  // Answered before anything else: a preflight carries no body, names a method this server may not
  // route, and must not be allowed to fall through to the static reader or a 404.
  if (method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  // Anything outside `/api` and `/health` is the web client. Checked first so a file can never be
  // shadowed by a route, and so an unknown path 404s as a missing file rather than a missing route.
  if (method === 'GET' && !pathname.startsWith('/api/') && pathname !== '/health') {
    const file = await readStatic(pathname);
    if (file) {
      res.writeHead(200, { 'content-type': file.contentType, 'cache-control': 'no-store' });
      res.end(file.body);
      console.log(`200 GET ${url}`);
      return;
    }
  }

  let reply: Reply;
  try {
    const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req);
    const device = req.headers['x-device-id'];
    reply = handle(
      { method, url, body, ...(typeof device === 'string' ? { device } : {}) },
      deps
    );
  } catch (error) {
    // A malformed snapshot on disk must not take the process down; the client gets a clear 500
    // and the next watch pass can fix the state.
    reply = { status: 500, body: { error: error instanceof Error ? error.message : 'unknown error' } };
  }
  res.writeHead(reply.status, { 'content-type': 'application/json; charset=utf-8', ...CORS });
  res.end(`${JSON.stringify(reply.body, null, 2)}\n`);
  // The URL only. The device id is a header for exactly this reason and must not be logged here.
  console.log(`${reply.status} ${method} ${url}`);
}

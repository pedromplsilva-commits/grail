import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { handle } from '../src/api/server.ts';
import type { ApiDeps, ApiRequest } from '../src/api/server.ts';
import { productKeyOf } from '../src/feed/feed.ts';
import { AliasTable } from '../src/matching/aliases.ts';
import { describe as summarise, dispatch } from '../src/notify/dispatch.ts';
import { readDevices, registerDevice, tokensForDevices } from '../src/notify/devices.ts';
import { loadResolver } from '../src/reference/load.ts';
import { emptySnapshot } from '../src/watch/changes.ts';
import type { ChangeEvent, ProductState } from '../src/watch/changes.ts';
import {
  clearWatch,
  devicesWatching,
  isDeviceId,
  readWatches,
  setWatch,
  watchesFor,
} from '../src/watch/watchlist.ts';

/** Scratch files, so a test never writes to the real watch list or the operator's push register. */
const scratch = mkdtempSync(join(tmpdir(), 'ptw-watches-'));
const path = join(scratch, 'watches.json');
const devicesPath = join(scratch, 'devices.json');
after(() => rmSync(scratch, { recursive: true, force: true }));

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const AT = '2026-10-06T10:00:00.000Z';

describe('the watch list', () => {
  it('rejects a device id that is not one', () => {
    assert.ok(isDeviceId(A));
    // Each of these is a thing a caller could send, and each would otherwise become a map key and
    // a filename-sized string on disk.
    assert.equal(isDeviceId(''), false);
    assert.equal(isDeviceId('../../etc/passwd'), false);
    assert.equal(isDeviceId('A'.repeat(32)), false, 'uppercase hex is a second spelling of the same id');
    assert.equal(isDeviceId('a'.repeat(31)), false);
    assert.equal(isDeviceId('a'.repeat(33)), false);
  });

  it('keeps one kind per device and product, replacing rather than accumulating', () => {
    setWatch(A, 'EN:me05:booster', 'restock', AT, path);
    setWatch(A, 'EN:me05:booster', 'updates', '2026-10-06T11:00:00.000Z', path);

    const mine = watchesFor(A, path);
    assert.equal(mine.length, 1, 'the two buttons are alternatives, not a pair');
    assert.equal(mine[0]?.kind, 'updates');
  });

  it('does not let one install change another install’s mind', () => {
    setWatch(B, 'EN:me05:booster', 'restock', AT, path);

    assert.equal(watchesFor(A, path)[0]?.kind, 'updates');
    assert.equal(watchesFor(B, path)[0]?.kind, 'restock');
    assert.equal(readWatches(path).length, 2);
  });

  it('sends a restock to both kinds and everything else only to the watchers', () => {
    // The containment that makes "Watch" a superset of "Notify when available". Enforced here so
    // dispatch cannot get it subtly wrong one event type at a time.
    assert.deepEqual(devicesWatching('EN:me05:booster', { restock: true }, path).sort(), [A, B]);
    assert.deepEqual(devicesWatching('EN:me05:booster', { restock: false }, path), [A]);
  });

  it('is silent by default — an unwatched product reaches nobody', () => {
    // The whole reversal, in one assertion. Before the watch button this list was every handset.
    assert.deepEqual(devicesWatching('EN:sv10:etb', { restock: true }, path), []);
  });

  it('can be undone, and says so when there was nothing to undo', () => {
    assert.equal(clearWatch(A, 'EN:me05:booster', path), true);
    assert.equal(clearWatch(A, 'EN:me05:booster', path), false);
    assert.deepEqual(watchesFor(A, path), []);
    assert.equal(watchesFor(B, path).length, 1, 'clearing one install left the other alone');
  });
});

describe('the push register, now that an install can name itself', () => {
  it('replaces an install’s token rather than collecting dead addresses', () => {
    registerDevice('ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]', A, AT, devicesPath);
    registerDevice('ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]', A, AT, devicesPath);

    const devices = readDevices(devicesPath);
    assert.equal(devices.length, 1, 'a rotated token is the same handset, not a second one');
    assert.equal(devices[0]?.token, 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]');
  });

  it('adopts a row the operator had already added by hand', () => {
    registerDevice('ExponentPushToken[cccccccccccccccccccccc]', B, AT, devicesPath);
    // Same token, different install id: the operator pasted it in before the app registered.
    const before = readDevices(devicesPath).length;
    registerDevice('ExponentPushToken[cccccccccccccccccccccc]', B, '2026-10-07T00:00:00.000Z', devicesPath);
    assert.equal(readDevices(devicesPath).length, before, 'adopted, not duplicated');
    assert.equal(readDevices(devicesPath).find((d) => d.device === B)?.addedAt, AT, 'kept its original date');
  });

  it('refuses anything that is not an Expo push token', () => {
    assert.equal(registerDevice('not-a-token', A, AT, devicesPath), false);
  });

  it('resolves watchers to the addresses they can actually be reached at', () => {
    assert.deepEqual(tokensForDevices([B], devicesPath), ['ExponentPushToken[cccccccccccccccccccccc]']);
    // An install nobody registered has no address, and asking for one is not an error.
    assert.deepEqual(tokensForDevices(['f'.repeat(32)], devicesPath), []);
  });
});

describe('dispatch, now that it filters', () => {
  const resolver = loadResolver(new AliasTable(), { get: () => undefined });

  /**
   * A listing whose title matches a real English set, so it resolves to a real product key.
   * The resolver above takes no user matches: a filing made from the app renames the very key
   * these assertions are written against.
   */
  const listing = (sku: string, title: string, priceEur?: number): ProductState => ({
    retailer: 'continente',
    sku,
    url: `https://www.continente.pt/produto/p-${sku}.html`,
    title,
    stock: 'in-stock',
    ...(priceEur === undefined ? {} : { priceEur }),
    firstSeenAt: AT,
    lastSeenAt: AT,
  });

  const restock = (state: ProductState): ChangeEvent => ({
    kind: 'restock',
    key: `continente:${state.sku}`,
    state,
    from: 'out-of-stock',
  });

  const PITCH_BLACK = listing('1', 'Pokémon - Cartas TCG Pitch Black Booster', 5.99);
  const key = productKeyOf(PITCH_BLACK, resolver);

  /** Records what would have gone to Expo instead of going there. */
  const spy = () => {
    const sent: Array<{ to: string; title: string; deepLink: string }> = [];
    const fetch = (async (_url: string, init?: { body?: string }) => {
      const batch = JSON.parse(init?.body ?? '[]') as Array<{
        to: string;
        title: string;
        data: { deepLink: string };
      }>;
      for (const m of batch) sent.push({ to: m.to, title: m.title, deepLink: m.data.deepLink });
      return {
        ok: true,
        json: async () => ({ data: batch.map(() => ({ status: 'ok', id: 'x' })) }),
      };
    }) as unknown as typeof globalThis.fetch;
    return { sent, fetch };
  };

  it('resolves a listing to the product key a person could have watched', () => {
    // The join the whole feature rests on: nobody watches `continente:1`, they watch the box.
    assert.equal(key, 'EN:me05:booster');
    assert.notEqual(key, 'continente:1');
  });

  it('sends nothing when nobody is watching, and says so', async () => {
    const { sent, fetch } = spy();
    const result = await dispatch([restock(PITCH_BLACK)], {
      resolver,
      fetch,
      watchers: () => [],
      tokens: () => [],
    });
    assert.deepEqual(sent, [], 'the reversal, in one assertion: a real restock reached no one');
    assert.equal(result.unwatched, 1);
    assert.match(summarise(result), /nobody is watching/);
  });

  it('sends only to the handsets that watched that exact product', async () => {
    const { sent, fetch } = spy();
    await dispatch([restock(PITCH_BLACK)], {
      resolver,
      fetch,
      watchers: (k) => (k === 'EN:me05:booster' ? [A] : [B]),
      tokens: (devices) => devices.map((d) => `ExponentPushToken[${d}]`),
    });
    assert.deepEqual(sent.map((m) => m.to), [`ExponentPushToken[${A}]`]);
  });

  it('deep-links to the product, not to the listing it happened at', async () => {
    // The link used to carry `retailer:sku`, which the detail screen has no page for once a
    // listing has matched a set — so every notification about a matched product led nowhere.
    const { sent, fetch } = spy();
    await dispatch([restock(PITCH_BLACK)], {
      resolver,
      fetch,
      watchers: () => [A],
      tokens: () => ['ExponentPushToken[x]'],
    });
    assert.equal(sent[0]?.deepLink, `/product/${encodeURIComponent('EN:me05:booster')}`);
  });

  it('treats a second shop listing a watched box as news about that box', async () => {
    // "A new retailer has the product in stock". Nobody could have watched `fnac:9` in advance;
    // it reaches the watcher because it resolves to the product key they did watch.
    const elsewhere: ProductState = { ...PITCH_BLACK, retailer: 'fnac', sku: '9' };
    const { sent, fetch } = spy();
    await dispatch(
      [{ kind: 'new-listing', key: 'fnac:9', state: elsewhere, purchasable: true }],
      {
        resolver,
        fetch,
        watchers: (k) => (k === 'EN:me05:booster' ? [A] : []),
        tokens: () => ['ExponentPushToken[x]'],
      }
    );
    assert.equal(sent.length, 1);
    assert.match(sent[0]?.title ?? '', /New at fnac · in stock/);
  });

  it('counts a watcher with no push token as unreached rather than pretending it sent', async () => {
    const { sent, fetch } = spy();
    const result = await dispatch([restock(PITCH_BLACK)], {
      resolver,
      fetch,
      watchers: () => [A],
      // A browser, a simulator, or an install that has not finished registering.
      tokens: () => [],
    });
    assert.deepEqual(sent, []);
    assert.equal(result.unwatched, 1);
    assert.equal(result.handsets, 0);
  });
});

describe('the write routes', () => {
  /** An in-memory store: these tests are about routing and refusal, not about the filesystem. */
  const made: Array<{ device: string; key: string; kind: string }> = [];
  const apiDeps = (): ApiDeps => ({
    readSnapshot: () => emptySnapshot(AT),
    readEvents: () => [],
    resolver: loadResolver(new AliasTable(), { get: () => undefined }),
    store: {
      list: (device) => watchesFor(device, path).map((w) => ({ ...w, device })),
      set: (device, key, kind, at) => {
        made.push({ device, key, kind });
        return { device, key, kind, at };
      },
      clear: () => true,
      setArrivals: () => true,
      arrivals: () => false,
      register: (token) => token.startsWith('ExponentPushToken['),
      match: () => ({ ok: true }),
    },
  });

  const call = (request: ApiRequest) => handle(request, apiDeps());

  it('refuses a write that does not say which install it is', () => {
    const anonymous = call({ method: 'PUT', url: '/api/watches/EN:me05:booster', body: { kind: 'updates' } });
    assert.equal(anonymous.status, 400);
    assert.match((anonymous.body as { error: string }).error, /x-device-id/);

    // A malformed id is refused for the same reason a missing one is: it would otherwise become a
    // shared bucket that every anonymous caller is subscribed to at once.
    const junk = call({ method: 'PUT', url: '/api/watches/EN:me05:booster', body: { kind: 'updates' }, device: 'me' });
    assert.equal(junk.status, 400);
    assert.equal(made.length, 0, 'nothing was written');
  });

  it('records a watch and gives back what it recorded', () => {
    const reply = call({
      method: 'PUT',
      url: '/api/watches/EN%3Ame05%3Abooster',
      body: { kind: 'restock' },
      device: A,
    });
    assert.equal(reply.status, 200);
    assert.deepEqual(made, [{ device: A, key: 'EN:me05:booster', kind: 'restock' }]);
  });

  it('refuses a kind it does not have a button for', () => {
    const reply = call({ method: 'PUT', url: '/api/watches/EN:me05:booster', body: { kind: 'everything' }, device: A });
    assert.equal(reply.status, 400);
    assert.equal(made.length, 1, 'still only the one good write');
  });

  it('takes a watch on a product the feed is not currently showing', () => {
    // The snapshot here is empty, so this key is in no section. Refusing would break the button at
    // the one moment it matters: when the box is sold out everywhere and has aged out of the feed.
    const reply = call({ method: 'PUT', url: '/api/watches/EN:me05:etb', body: { kind: 'restock' }, device: A });
    assert.equal(reply.status, 200);
  });

  it('keeps the device id out of the URL', () => {
    // A guard against someone "simplifying" this to `?device=`. The server logs every URL it
    // answers, so a query parameter here would put an install id in the access log forever.
    const reply = call({ method: 'GET', url: `/api/watches?device=${A}` });
    assert.equal(reply.status, 400, 'the query parameter is not a way in');
  });

  it('answers a watch list with the keys and no feed item for products that aged out', () => {
    const reply = call({ method: 'GET', url: '/api/watches', device: B });
    assert.equal(reply.status, 200);
    const { watches } = reply.body as { watches: Array<{ key: string; item: unknown }> };
    assert.equal(watches.length, 1);
    assert.equal(watches[0]?.item, null, 'still watched, just not in today’s feed');
  });

  it('registers a handset, and refuses a token that is not one', () => {
    assert.equal(
      call({ method: 'POST', url: '/api/devices', body: { token: 'ExponentPushToken[x]' }, device: A }).status,
      200
    );
    assert.equal(call({ method: 'POST', url: '/api/devices', body: { token: 'nope' }, device: A }).status, 400);
    assert.equal(call({ method: 'POST', url: '/api/devices', body: {}, device: A }).status, 400);
  });

  it('refuses the wrong verb rather than quietly doing nothing', () => {
    assert.equal(call({ method: 'GET', url: '/api/devices', device: A }).status, 400);
    assert.equal(call({ method: 'POST', url: '/api/watches/EN:me05:booster', device: A }).status, 400);
  });

  it('503s rather than 404s when no write store is configured', () => {
    // A server built for reads only should say it cannot store this, not pretend the route is
    // missing — the client would retry a 404 forever on the theory it had the path wrong.
    const readOnly: ApiDeps = {
      readSnapshot: () => emptySnapshot(AT),
      readEvents: () => [],
      resolver: loadResolver(new AliasTable(), { get: () => undefined }),
    };
    const reply = handle({ method: 'PUT', url: '/api/watches/EN:me05:booster', body: { kind: 'updates' }, device: A }, readOnly);
    assert.equal(reply.status, 503);
  });
});

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { dispatch } from '../src/notify/dispatch.ts';
import { readDevices, registerDevice, setArrivals, tokensForArrivals } from '../src/notify/devices.ts';
import { arrivalsNotification } from '../src/notify/payload.ts';
import { AliasTable } from '../src/matching/aliases.ts';
import { loadResolver } from '../src/reference/load.ts';
import type { ChangeEvent, ProductState } from '../src/watch/changes.ts';

/**
 * First-sighting alerts — the one notification that is not product-scoped.
 *
 * The case these cover is the 30th-anniversary launch of 2026-10-26: ten listings appeared in a
 * single discovery pass, every one of them already sold out. Under the watch rules alone that is
 * silence twice over — nobody can watch a box that has never existed, and the purchasable gate
 * rejects a launch page that goes up out of stock.
 */

const scratch = mkdtempSync(join(tmpdir(), 'ptw-arrivals-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const TOKEN_A = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const TOKEN_B = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]';
const DEVICE_A = 'a'.repeat(32);
const DEVICE_B = 'b'.repeat(32);
const AT = '2026-10-26T15:55:12.692Z';

const state = (over: Partial<ProductState> = {}): ProductState => ({
  retailer: 'continente',
  sku: '9002146',
  url: 'https://www.continente.pt/produto/p-9002146.html',
  title: 'Pokémon - Cartas TCG: Elite Trainer Box 30 Anos',
  stock: 'out-of-stock',
  priceEur: 79.99,
  firstSeenAt: AT,
  lastSeenAt: AT,
  ...over,
});

const arrival = (over: Partial<ProductState> = {}, purchasable = false): ChangeEvent => ({
  kind: 'new-listing',
  key: `continente:${over.sku ?? '9002146'}`,
  state: state(over),
  purchasable,
});

describe('the arrivals subscription, on the device register', () => {
  const path = join(scratch, 'devices.json');
  const fresh = (): void => writeFileSync(path, '[]');

  it('is off until asked for, so silence stays the default', () => {
    fresh();
    registerDevice(TOKEN_A, DEVICE_A, AT, path);
    assert.deepEqual(tokensForArrivals(path), []);
  });

  it('turns on and off, and reports an unregistered install rather than inventing a row', () => {
    fresh();
    registerDevice(TOKEN_A, DEVICE_A, AT, path);

    assert.equal(setArrivals(DEVICE_A, true, path), true);
    assert.deepEqual(tokensForArrivals(path), [TOKEN_A]);

    assert.equal(setArrivals(DEVICE_A, false, path), true, 'the install exists, so turning it off succeeds');
    assert.deepEqual(tokensForArrivals(path), [], 'off removes it from the delivery list');

    assert.equal(setArrivals('c'.repeat(32), true, path), false, 'no push registration yet');
    assert.equal(readDevices(path).length, 1, 'and no row was created for it');
  });

  it('survives a token rotation, which is when a lost preference would go unnoticed', () => {
    fresh();
    registerDevice(TOKEN_A, DEVICE_A, AT, path);
    setArrivals(DEVICE_A, true, path);

    // A reinstall, a restore or an OS migration issues a new token for the same install.
    registerDevice(TOKEN_B, DEVICE_A, '2026-10-27T09:00:00.000Z', path);

    assert.deepEqual(tokensForArrivals(path), [TOKEN_B]);
    assert.equal(readDevices(path).length, 1, 'upsert, not append');
  });

  it('keeps one install’s preference off another’s', () => {
    fresh();
    registerDevice(TOKEN_A, DEVICE_A, AT, path);
    registerDevice(TOKEN_B, DEVICE_B, AT, path);
    setArrivals(DEVICE_A, true, path);
    assert.deepEqual(tokensForArrivals(path), [TOKEN_A]);
  });
});

describe('what a first sighting says', () => {
  it('states that a single arrival is not buyable, rather than implying it is', () => {
    const n = arrivalsNotification([arrival()]);
    assert.equal(n?.title, 'New at Continente · not in stock yet');
    assert.match(n?.body ?? '', /Elite Trainer Box 30 Anos/);
    assert.equal(n?.body.includes('Pokémon - Cartas TCG'), false, 'boilerplate is stripped');
  });

  it('says in stock when it is', () => {
    assert.equal(
      arrivalsNotification([arrival({ stock: 'in-stock' }, true)])?.title,
      'New at Continente · in stock'
    );
  });

  it('batches a launch into one banner instead of ten', () => {
    const launch = ['9002146', '9002147', '9002148'].map((sku) => arrival({ sku }));
    const n = arrivalsNotification(launch);
    assert.equal(n?.title, '3 new at Continente');
    assert.equal(n?.body, 'None in stock yet. Open to watch them before they land.');
    assert.equal(n?.deepLink, '/', 'a batch has no single product to open');
  });

  it('counts the buyable ones, because a batch that hides that would mislead', () => {
    const n = arrivalsNotification([
      arrival({ sku: '1' }),
      arrival({ sku: '2', stock: 'in-stock' }, true),
    ]);
    assert.match(n?.body ?? '', /^1 in stock now/);
  });

  it('is null when nothing arrived', () => {
    assert.equal(arrivalsNotification([]), null);
    assert.equal(
      arrivalsNotification([{ kind: 'sold-out', key: 'continente:1', state: state() }]),
      null
    );
  });
});

describe('dispatching a launch nobody could have watched', () => {
  const resolver = loadResolver(new AliasTable(), { get: () => undefined });

  it('reaches the arrivals subscriber even though the watch gate rejects every event', async () => {
    const sent: string[] = [];
    const result = await dispatch([arrival({ sku: '1' }), arrival({ sku: '2' })], {
      resolver,
      // Nobody is watching anything — the state the real system was in on 2026-10-26.
      watchers: () => [],
      tokens: () => [],
      arrivalTokens: () => [TOKEN_A],
      fetch: (async (_url: string, init: { body?: string }) => {
        for (const m of JSON.parse(String(init.body)) as Array<{ to: string; title: string }>) {
          sent.push(`${m.to} :: ${m.title}`);
        }
        return {
          ok: true,
          json: async () => ({ data: [{ status: 'ok', id: '1' }] }),
        };
      }) as unknown as typeof globalThis.fetch,
    });

    assert.equal(sent.length, 1, 'one banner for the whole launch');
    assert.equal(sent[0], `${TOKEN_A} :: 2 new at Continente`);
    assert.equal(result.handsets, 1);
    assert.equal(result.sent, 1);
  });

  it('sends nothing when no install subscribed', async () => {
    const result = await dispatch([arrival()], {
      resolver,
      watchers: () => [],
      tokens: () => [],
      arrivalTokens: () => [],
      fetch: (async () => {
        throw new Error('must not reach the transport');
      }) as unknown as typeof globalThis.fetch,
    });
    assert.equal(result.sent, 0);
    assert.equal(result.handsets, 0);
  });
});

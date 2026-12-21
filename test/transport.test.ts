import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Notification } from '../src/notify/payload.ts';
import { MAX_BATCH, batch, isPushToken, send, toMessages } from '../src/notify/transport.ts';
import type { PushMessage, Ticket } from '../src/notify/transport.ts';

const notification = (over: Partial<Notification> = {}): Notification => ({
  key: 'continente:1',
  title: 'Back in stock at Continente',
  body: 'Pitch Black Booster · 5,99 €',
  deepLink: '/product/continente%3A1',
  ...over,
});

const TOKEN = 'ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]';

/**
 * A fetch that records what it was called with and replies with the tickets it was handed. One
 * response per call, so a test can give a different answer to each batch.
 */
function stubFetch(responses: Array<{ ok?: boolean; status?: number; tickets?: Ticket[] }>) {
  const calls: PushMessage[][] = [];
  const fetch = (async (_url: string, init?: { body?: string; headers?: Record<string, string> }) => {
    calls.push(JSON.parse(init?.body ?? '[]') as PushMessage[]);
    const next = responses[calls.length - 1] ?? { tickets: [] };
    return {
      ok: next.ok ?? true,
      status: next.status ?? 200,
      statusText: 'OK',
      json: async () => ({ data: next.tickets ?? [] }),
    };
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

describe('what goes on the wire', () => {
  it('cannot carry a retailer URL, because the payload it is built from has no field for one', () => {
    // Enforced structurally rather than by convention: a message is assembled only from a
    // `Notification`, which holds a route and never `buyUrl`. This test guards the assembly.
    const [message] = toMessages([notification()], [TOKEN]);
    assert.ok(!JSON.stringify(message).includes('continente.pt'));
    assert.equal(message?.data.deepLink, '/product/continente%3A1');
    assert.equal(message?.data.key, 'continente:1');
  });

  it('names an Android channel, without which high priority means nothing', () => {
    // This is the test that was missing while the bug existed. The app creates a HIGH-importance
    // channel at startup; a message that does not name one is delivered to Expo’s default channel
    // at default importance, so it reaches the shade with no heads-up banner. Every assertion
    // about `priority` below is void without this one.
    const [message] = toMessages([notification()], [TOKEN]);
    assert.equal(message?.channelId, 'restocks');
  });

  it('keeps arrivals in their own channel, so Android can mute them separately', () => {
    const [message] = toMessages([notification({ channelId: 'arrivals' })], [TOKEN]);
    assert.equal(message?.channelId, 'arrivals');
  });
  it('sends every notification to every registered handset', () => {
    const second = 'ExponentPushToken[yyyyyyyyyyyyyyyyyyyyyy]';
    const messages = toMessages([notification(), notification({ key: 'continente:2' })], [TOKEN, second]);
    assert.equal(messages.length, 4);
    assert.deepEqual(
      messages.map((m) => m.to),
      [TOKEN, second, TOKEN, second]
    );
  });

  it('drops a token that is not an Expo token rather than letting it reject the batch', () => {
    // Expo rejects the whole request over one malformed entry, so a single bad token would cost
    // every good message alongside it.
    assert.ok(isPushToken(TOKEN));
    assert.ok(!isPushToken('not-a-token'));
    const messages = toMessages([notification()], [TOKEN, 'not-a-token', '']);
    assert.deepEqual(
      messages.map((m) => m.to),
      [TOKEN]
    );
  });

  it('asks for immediate delivery and gives up after an hour', () => {
    const [message] = toMessages([notification()], [TOKEN]);
    assert.equal(message?.priority, 'high');
    assert.equal(message?.ttl, 3600);
  });
});

describe('batching', () => {
  it('never exceeds the size Expo accepts', () => {
    const tokens = Array.from({ length: 250 }, (_, i) => `ExpoPushToken[${'x'.repeat(i + 1)}]`);
    const chunks = batch(toMessages([notification()], tokens));
    assert.deepEqual(
      chunks.map((c) => c.length),
      [MAX_BATCH, MAX_BATCH, 50]
    );
  });

  it('sends nothing when there is nothing to send', () => {
    assert.deepEqual(batch([]), []);
  });
});

describe('sending', () => {
  it('splits a long run across requests and keeps the tickets in order', async () => {
    const tokens = Array.from({ length: 150 }, (_, i) => `ExpoPushToken[${'x'.repeat(i + 1)}]`);
    const messages = toMessages([notification()], tokens);
    const { fetch, calls } = stubFetch([
      { tickets: Array.from({ length: 100 }, (_, i) => ({ status: 'ok', id: `a${i}` })) },
      { tickets: Array.from({ length: 50 }, (_, i) => ({ status: 'ok', id: `b${i}` })) },
    ]);

    const result = await send(messages, { fetch });

    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.length, 100);
    assert.equal(calls[1]?.length, 50);
    assert.equal(result.tickets.length, 150);
    assert.deepEqual(result.tickets[0], { status: 'ok', id: 'a0' });
    assert.deepEqual(result.tickets[149], { status: 'ok', id: 'b49' });
  });

  it('reports a dead handset without failing the ninety-nine that are fine', async () => {
    const dead = 'ExpoPushToken[deaddeaddeaddeaddeaddead]';
    const messages = toMessages([notification()], [TOKEN, dead]);
    const { fetch } = stubFetch([
      {
        tickets: [
          { status: 'ok', id: 'sent' },
          { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } },
        ],
      },
    ]);

    const result = await send(messages, { fetch });

    assert.deepEqual(result.unregistered, [dead]);
    assert.equal(result.tickets.length, 2);
  });

  it('keeps a token whose message failed for some other reason', async () => {
    // Only `DeviceNotRegistered` means the handset is gone. Dropping a token over a rate limit or a
    // transient Expo fault would silently unsubscribe someone who is still waiting for alerts.
    const messages = toMessages([notification()], [TOKEN]);
    const { fetch } = stubFetch([
      { tickets: [{ status: 'error', message: 'slow down', details: { error: 'MessageRateExceeded' } }] },
    ]);

    const result = await send(messages, { fetch });

    assert.deepEqual(result.unregistered, []);
  });

  it('throws when the request itself fails, because that is not partial', async () => {
    const messages = toMessages([notification()], [TOKEN]);
    const { fetch } = stubFetch([{ ok: false, status: 502 }]);
    await assert.rejects(() => send(messages, { fetch }), /502/);
  });

  it('authenticates only when there is a token to authenticate with', async () => {
    const messages = toMessages([notification()], [TOKEN]);
    const seen: Array<Record<string, string>> = [];
    const fetch = (async (_url: string, init?: { headers?: Record<string, string> }) => {
      seen.push(init?.headers ?? {});
      return { ok: true, status: 200, statusText: 'OK', json: async () => ({ data: [] }) };
    }) as unknown as typeof globalThis.fetch;

    await send(messages, { fetch });
    assert.equal(seen[0]?.authorization, undefined);

    await send(messages, { fetch, accessToken: 'secret' });
    assert.equal(seen[1]?.authorization, 'Bearer secret');
  });
});

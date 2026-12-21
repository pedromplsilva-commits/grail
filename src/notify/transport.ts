/**
 * Getting a notification to a handset, via Expo's push service.
 *
 * `payload.ts` decides what a notification *says*; this decides how it travels. The split matters
 * because the words were settled long before a transport existed, and they should not have to move
 * again if the transport changes.
 *
 * **Why Expo rather than APNs and FCM directly.** Talking to APNs needs a signed JWT from a p8 key,
 * an HTTP/2 client and a certificate rotation story; FCM needs a service account and OAuth. Expo's
 * push service fans out to both behind one authenticated POST, which is the difference between this
 * file and a subsystem. The cost is a third party in the delivery path — recorded honestly rather
 * than hidden, because the product's core promise rides on it.
 *
 * **Zero runtime dependencies, like the rest of the server.** This is `fetch` and JSON. Nothing here
 * needs a package.
 *
 * **No retailer URL ever reaches the wire.** A message is built only from a `Notification`, which
 * structurally cannot hold `buyUrl`; `data` carries the in-app route and the key. There is no
 * branch here that could put one on the wire, because there is no field to put it in.
 */

import type { Notification } from './payload.ts';

/** Expo rejects a batch larger than this, so batching is a protocol requirement, not a nicety. */
export const MAX_BATCH = 100;

const ENDPOINT = 'https://exp.host/--/api/v2/push/send';

/** The shape Expo hands out. Anything else is a bug in registration, not a delivery failure. */
const TOKEN = /^Expo(nent)?PushToken\[[^\]]+\]$/;

export const isPushToken = (value: string): boolean => TOKEN.test(value);

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  /** Read by the app on tap. `deepLink` is a route, never a URL — see `payload.ts`. */
  data: { deepLink: string; key: string };
  sound: 'default';
  /**
   * A restock sells out in minutes, which is the whole reason this app exists. Normal priority lets
   * Android batch the message into a maintenance window and iOS defer it; by the time it lands the
   * product is gone and the notification is an apology. This is the rare case where high priority is
   * the honest setting rather than an act of self-importance.
   */
  priority: 'high';
  /**
   * Which Android channel to deliver into. Ignored by iOS.
   *
   * **Omitting this undoes `priority: 'high'` above.** On Android the channel owns importance, and
   * a message with no `channelId` lands in Expo's default channel at default importance — which
   * shows no heads-up banner. The app creates a HIGH-importance channel at startup precisely to
   * avoid that (see `mobile/src/push.ts`), and for a while nothing asked for it: the channel was
   * built and then not used, so every Android alert would have arrived silently in the shade.
   */
  channelId: string;
  /**
   * If it has not arrived within the hour it is no longer news, and a notification about stock that
   * went hours ago actively damages trust in every future one.
   */
  ttl: 3600;
};

export type Ticket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message: string; details?: { error?: string } };

export type SendResult = {
  /** One ticket per message, in the order sent. */
  tickets: Ticket[];
  /**
   * Tokens Expo says are dead — the app was uninstalled, or the token was rotated. The caller must
   * drop these. Keeping them means every future pass re-sends to a handset that is gone, and Expo
   * eventually rate-limits a sender that will not listen.
   */
  unregistered: string[];
};

export type SendDeps = {
  /** Injected so the tests never touch the network, and so a caller can add retry or logging. */
  fetch: typeof globalThis.fetch;
  /** Expo access token. Optional: unset is valid for a project with push security disabled. */
  accessToken?: string | undefined;
};

/**
 * One message per token per notification.
 *
 * Tokens that are not Expo tokens are dropped rather than sent: the push service would reject the
 * whole batch over one malformed entry, which would lose the good messages alongside the bad one.
 */
export function toMessages(
  notifications: readonly Notification[],
  tokens: readonly string[]
): PushMessage[] {
  const valid = tokens.filter(isPushToken);
  const messages: PushMessage[] = [];
  for (const n of notifications) {
    for (const to of valid) {
      messages.push({
        to,
        title: n.title,
        body: n.body,
        data: { deepLink: n.deepLink, key: n.key },
        sound: 'default',
        priority: 'high',
        // Two channels, so Android's own notification settings can silence one without the other.
        // A reader who finds "10 new at Continente" too chatty should be able to mute that and
        // still be told the box they watched came back — the in-app toggle only covers arrivals.
        channelId: n.channelId ?? 'restocks',
        ttl: 3600,
      });
    }
  }
  return messages;
}

export function batch<T>(items: readonly T[], size = MAX_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Send, batched, and report what came back.
 *
 * Does not throw on a per-message error: a batch where one token is dead and ninety-nine are fine is
 * a success for ninety-nine people, and turning that into an exception would lose them. A transport
 * failure — the request itself failing, or a non-200 — does throw, because that is not partial.
 */
export async function send(
  messages: readonly PushMessage[],
  deps: SendDeps
): Promise<SendResult> {
  const tickets: Ticket[] = [];
  const unregistered: string[] = [];

  for (const chunk of batch(messages)) {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json',
    };
    if (deps.accessToken) headers.authorization = `Bearer ${deps.accessToken}`;

    const response = await deps.fetch(ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(chunk),
    });

    if (!response.ok) {
      throw new Error(`expo push failed: ${response.status} ${response.statusText}`);
    }

    const payload = (await response.json()) as { data?: Ticket[] };
    const batchTickets = payload.data ?? [];
    tickets.push(...batchTickets);

    // Expo returns tickets positionally, so a ticket's index identifies the message that produced
    // it and therefore the token to drop.
    batchTickets.forEach((ticket, i) => {
      const message = chunk[i];
      if (
        ticket.status === 'error' &&
        ticket.details?.error === 'DeviceNotRegistered' &&
        message !== undefined
      ) {
        unregistered.push(message.to);
      }
    });
  }

  return { tickets, unregistered };
}

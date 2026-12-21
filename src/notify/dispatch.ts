/**
 * Turning alertable changes into delivered notifications — **to the people who asked for them.**
 *
 * Shared by `scripts/watch-once.ts` and the `scripts/watch.ts` loop so the one-shot pass and the
 * long-running one cannot drift on what gets sent, to whom, or what happens when Expo says a
 * handset is gone.
 *
 * **This file used to broadcast.** Every alertable event went to every registered token, which was
 * defensible when the audience was the operator and the catalogue was 26 SKUs, and stops being
 * defensible the moment either grows. The operator chose *"watch filters alerts"* (2026-10-06):
 * you hear about products you watched, and about nothing else. Silence is the default. A restock on
 * a box nobody opened now goes out to nobody, and that is the feature — the brief's promise is that
 * a notification means something, and the fastest way to break it is to send one that doesn't.
 *
 * **The join happens here because this is the only place that has both halves.** A change event is
 * keyed by listing (`retailer:sku`); a watch is keyed by product. Resolving one to the other needs
 * the matching ladder, so this module takes a `Resolver` and asks `productKeyOf` — the same
 * function the feed uses, so a watcher and a card can never disagree about which box this is.
 */

import { productKeyOf } from '../feed/feed.ts';
import type { Resolver } from '../matching/resolve.ts';
import { answersAvailability } from '../watch/changes.ts';
import type { ChangeEvent } from '../watch/changes.ts';
import { devicesWatching } from '../watch/watchlist.ts';
import { removeDevices, tokensForArrivals, tokensForDevices } from './devices.ts';
import { arrivalsNotification, notificationFor } from './payload.ts';
import { send, toMessages } from './transport.ts';

export type DispatchResult = {
  /** Distinct handsets this pass actually addressed, after filtering to watchers. */
  handsets: number;
  /** Alertable changes nobody had watched. The common case, and not a failure. */
  unwatched: number;
  sent: number;
  failed: number;
  /** Dead tokens removed from the register. */
  dropped: number;
  /** Set when delivery failed outright. The crawl still succeeded; only the push did not. */
  error?: string;
};

export type DispatchDeps = {
  /** Needed to turn a `retailer:sku` event into the product key a person can have watched. */
  resolver: Resolver;
  fetch?: typeof globalThis.fetch;
  /** Injected only by tests, so a dispatch can be exercised without a watch list on disk. */
  watchers?: typeof devicesWatching;
  tokens?: typeof tokensForDevices;
  /** Likewise for the arrivals subscription, which reads the device register rather than watches. */
  arrivalTokens?: typeof tokensForArrivals;
  arrivalsNotification?: typeof arrivalsNotification;
};

export async function dispatch(
  events: readonly ChangeEvent[],
  deps: DispatchDeps
): Promise<DispatchResult> {
  const watchers = deps.watchers ?? devicesWatching;
  const toTokens = deps.tokens ?? tokensForDevices;

  const reached = new Set<string>();
  let unwatched = 0;
  const messages = [];

  for (const event of events) {
    const key = productKeyOf(event.state, deps.resolver);
    // A notify-when-available watcher hears only the events that answer their one question; a
    // full watcher hears everything. The containment is decided in `watchlist.ts` so that adding
    // an event kind here cannot quietly widen who gets woken.
    const devices = watchers(key, { restock: answersAvailability(event) });
    if (devices.length === 0) {
      unwatched += 1;
      continue;
    }

    const notification = notificationFor(event, key);
    if (!notification) continue;

    const tokens = toTokens(devices);
    // Watched by someone whose handset has no push token — a browser, a simulator, or an install
    // that has not finished registering. Counted as unwatched for reporting, because from the
    // delivery side nothing happened, and the watch itself is still perfectly good.
    if (tokens.length === 0) {
      unwatched += 1;
      continue;
    }

    for (const token of tokens) reached.add(token);
    messages.push(...toMessages([notification], tokens));
  }

  // First sightings, which the watch gate above can never pass: a product nobody has seen is a
  // product nobody can have watched. This is the one subscription that is not product-scoped, so
  // it is answered here rather than being squeezed into `devicesWatching`.
  const arrivals = (deps.arrivalsNotification ?? arrivalsNotification)(events);
  if (arrivals) {
    const tokens = (deps.arrivalTokens ?? tokensForArrivals)();
    for (const token of tokens) reached.add(token);
    if (tokens.length > 0) messages.push(...toMessages([arrivals], tokens));
  }

  const handsets = reached.size;
  if (messages.length === 0) return { handsets, unwatched, sent: 0, failed: 0, dropped: 0 };

  try {
    const { tickets, unregistered } = await send(messages, {
      fetch: deps.fetch ?? globalThis.fetch,
      accessToken: process.env['EXPO_ACCESS_TOKEN'],
    });
    const failed = tickets.filter((t) => t.status === 'error').length;
    return {
      handsets,
      unwatched,
      sent: tickets.length - failed,
      failed,
      dropped: removeDevices(unregistered),
    };
  } catch (error) {
    // Deliberately not rethrown. The pass has already written its snapshot and events; treating a
    // push outage as a failed pass would tell a cron wrapper the crawl was lost, which is false.
    return {
      handsets,
      unwatched,
      sent: 0,
      failed: messages.length,
      dropped: 0,
      error: (error as Error).message,
    };
  }
}

/** One line, so both scripts report delivery the same way. */
export function describe(result: DispatchResult): string {
  if (result.error) return `push failed: ${result.error}`;
  const quiet = result.unwatched > 0 ? ` (${result.unwatched} unwatched)` : '';
  // Said plainly rather than as an absence, because "0 sent" after a real restock looks like a bug
  // and is in fact the system working exactly as asked.
  if (result.sent === 0 && result.failed === 0) return `not pushed: nobody is watching${quiet}`;
  const dropped = result.dropped > 0 ? `, dropped ${result.dropped} dead handset(s)` : '';
  return `pushed ${result.sent} to ${result.handsets} handset(s), failed ${result.failed}${dropped}${quiet}`;
}

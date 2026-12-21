import { isAlertable } from '../watch/changes.ts';
import type { ChangeEvent } from '../watch/changes.ts';

/**
 * What a push notification says.
 *
 * EXPERIENCE.md calls the notification "the product's actual front door" and sets a hard bar:
 * **retailer, product name, price and buyability must all be legible from the lock-screen banner
 * alone, without unlocking.** That is a content contract, and it holds whether the transport is
 * APNs, FCM or a line on stdout — so it is settled here, now, rather than inside an iOS client that
 * does not exist yet.
 *
 * This module does not send anything. Transport is genuinely blocked on APNs credentials and an app
 * to register them; the words are not.
 */

/** Two retailers in v1. An unknown one renders as its own key rather than being dropped. */
const RETAILERS: Record<string, string> = {
  continente: 'Continente',
  toysrus: 'Toys R Us',
};

export const retailerName = (retailer: string): string => RETAILERS[retailer] ?? retailer;

/**
 * Retailer chrome every title carries and no reader needs.
 *
 * All 26 live continente titles open with some spelling of "Pokémon - Cartas TCG": with a hyphen or
 * an en-dash, with a trailing dash, a colon, or nothing. That prefix is 22 characters of the most
 * valuable space the product has — a banner reading "Pokémon - Cartas TCG - Pitch Bl…" fails the
 * legibility bar outright — and it says only that this is a Pokémon TCG product, which is the whole
 * subject of the app.
 */
const BOILERPLATE = /^pok[eé]mon\s*[-–—]?\s*cartas\s+tcg\s*[-–—:]?\s*/i;

/**
 * The product name as a lock screen should show it.
 *
 * "Versão Japonesa" is deliberately *kept*: it names the print run, and a collector chasing the
 * Japanese release needs that before they tap, not after.
 */
export function bannerTitle(title: string): string {
  const short = title.replace(BOILERPLATE, '').replace(/\s+/g, ' ').trim();
  return short || title.replace(/\s+/g, ' ').trim();
}

/** Portuguese convention: comma decimal, symbol after the number. */
export function priceLabel(eur: number | undefined): string {
  return eur === undefined ? 'price not listed' : `${eur.toFixed(2).replace('.', ',')} €`;
}

export type Notification = {
  key: string;
  title: string;
  body: string;
  /**
   * The Android channel this belongs in. Absent means the stock channel.
   *
   * Here rather than in transport because it is an editorial judgement — which kind of
   * interruption this is — not a delivery detail.
   */
  channelId?: string;
  /**
   * Where a tap lands: **product detail, inside the app.**
   *
   * Never the retailer. An alert fires on a stock change the watcher saw at some earlier moment,
   * and EXPERIENCE.md forbids asserting stock without saying when we looked — a tap that jumped
   * straight to the shop would skip the one screen that qualifies the claim. So the payload does
   * not carry the outbound URL at all, and a payload that does not hold it cannot leak it.
   *
   * A route rather than a URL, because the scheme belongs to the client that registers it. It must
   * match a route the client actually has: `/product/:key`, singular, with the key percent-encoded
   * because a key contains colons and the colon is a path-segment delimiter.
   *
   * **The key here is the product key, not the listing key.** It used to be `event.key`, which is
   * `retailer:sku` — a key the detail screen only has a page for when the listing matched no set at
   * all. For everything that *did* match, the link led nowhere. That is why `notificationFor` now
   * takes the product key as an argument.
   */
  deepLink: string;
};

/**
 * What the banner says, by kind.
 *
 * The title carries the news and the body carries the product, because a lock screen truncates the
 * body first. A price change states both numbers: "cheaper" without the old price is something the
 * reader has to take on trust, and the point of the line is that they can judge it at a glance and
 * decide *not* to tap.
 */
function headline(event: ChangeEvent, where: string): string {
  if (event.kind === 'restock') return `Back in stock at ${where}`;
  if (event.kind === 'price-change') {
    // Named in both directions. A watcher asked to hear about price moves, and only reporting the
    // falls would make the silences dishonest — a box quietly getting more expensive is exactly
    // the thing someone deciding whether to wait needs to know.
    const direction = event.to < event.from ? 'Price drop' : 'Price up';
    return `${direction} at ${where} · ${priceLabel(event.from)} → ${priceLabel(event.to)}`;
  }
  return `New at ${where} · in stock`;
}

/**
 * The notification for an event, or null when the event is not alertable.
 *
 * `productKey` is where a tap lands. It defaults to the event's own key so a caller with no
 * resolver to hand — the watch loop, printing the banner to stdout — still produces the right
 * words, and only the link falls back to what it used to be.
 *
 * Buyability needs no separate field: every kind that reaches here is one the reader can act on,
 * so the titles may state stock as fact.
 */
export function notificationFor(event: ChangeEvent, productKey: string = event.key): Notification | null {
  if (!isAlertable(event)) return null;
  return {
    key: productKey,
    title: headline(event, retailerName(event.state.retailer)),
    body: `${bannerTitle(event.state.title)} · ${priceLabel(event.state.priceEur)}`,
    deepLink: `/product/${encodeURIComponent(productKey)}`,
  };
}

export function notificationsFor(events: readonly ChangeEvent[]): Notification[] {
  return events.map((e) => notificationFor(e)).filter((n): n is Notification => n !== null);
}

/**
 * One notification for everything a shop has just listed for the first time.
 *
 * **Batched on purpose.** A refresh pass finds one new thing at a time, but a discovery pass finds
 * a whole launch at once — the 30th-anniversary line arrived as ten listings in a single pass on
 * 2026-10-26. Ten banners for one event is the exact failure the alert rules exist to prevent, and
 * a reader who silences the app after the first launch hears nothing about the next one.
 *
 * **Stock is stated, never implied.** Unlike every other alert here, this one fires for products
 * that cannot be bought yet: a launch page usually goes up sold out, and knowing it exists is the
 * point. So a single arrival says which it is, and a batch counts the buyable ones — telling
 * someone ten boxes landed, when none can be bought, would be a banner that lies by omission.
 *
 * Returns null when nothing arrived.
 */
export function arrivalsNotification(events: readonly ChangeEvent[]): Notification | null {
  const arrivals = events.filter((e) => e.kind === 'new-listing');
  const first = arrivals[0];
  if (!first) return null;

  const where = retailerName(first.state.retailer);

  if (arrivals.length === 1) {
    const buyable = first.kind === 'new-listing' && first.purchasable;
    return {
      channelId: 'arrivals',
      key: first.key,
      title: `New at ${where} · ${buyable ? 'in stock' : 'not in stock yet'}`,
      body: `${bannerTitle(first.state.title)} · ${priceLabel(first.state.priceEur)}`,
      deepLink: `/product/${encodeURIComponent(first.key)}`,
    };
  }

  const buyable = arrivals.filter((e) => e.kind === 'new-listing' && e.purchasable).length;
  return {
    channelId: 'arrivals',
    key: 'arrivals',
    title: `${arrivals.length} new at ${where}`,
    body:
      buyable === 0
        ? 'None in stock yet. Open to watch them before they land.'
        : `${buyable} in stock now · ${bannerTitle(first.state.title)} and others`,
    // The feed root, not a product: a batch has no single box to open, and picking one for the
    // reader would be choosing on their behalf — the same reason a merged product card has no URL.
    deepLink: '/',
  };
}

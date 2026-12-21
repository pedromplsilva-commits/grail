import { continente } from './continente.ts';
import type { Http } from './http.ts';
import type { Retailer } from './retailer.ts';

/**
 * Every retailer the watcher reads, in order.
 *
 * This list is the whole configuration. Adding a retailer is writing its module and adding it here;
 * nothing downstream is enumerated by retailer, because the snapshot, the matcher, the feed and the
 * notification payload all key on `retailer:sku` and treat the retailer as data.
 *
 * v1 is continente alone. toysrus.pt is in the brief and blocked on a Cloudflare challenge that a
 * plain GET cannot pass. centroxogo.pt was evaluated on 2026-09-30 and deferred: its JSON-LD is the
 * cleanest of the three — `parseProduct` read it unmodified, and it publishes a GTIN-13 where
 * continente publishes none — but it stopped accepting connections from us after ten requests at
 * the polite 1.5s interval, and a refresh cadence cannot be promised against a host whose rate
 * limit is unknown and enforced by silence.
 */
export function allRetailers(http: Http): Retailer[] {
  return [continente(http)];
}

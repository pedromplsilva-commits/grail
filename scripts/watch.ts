/**
 * The watch loop.
 *
 *   npm run watch                      # refresh every 10 min, discover every 6 h
 *   REFRESH_MS=120000 npm run watch    # tighter cadence
 *
 * Ctrl-C finishes the pass in flight and exits; it does not abandon a half-written snapshot.
 */

import { politeHttp } from '../src/ingest/http.ts';
import { allRetailers } from '../src/ingest/retailers.ts';
import { describe, dispatch } from '../src/notify/dispatch.ts';
import { notificationsFor } from '../src/notify/payload.ts';
import { loadResolver } from '../src/reference/load.ts';
import { DEFAULT_CADENCE, runForever } from '../src/watch/schedule.ts';
import { appendEvents, readSnapshot, writeSnapshot } from '../src/watch/store.ts';

const retailers = allRetailers(politeHttp());
/**
 * Loaded once and held for the life of the loop. Dispatch needs it to turn a `retailer:sku` change
 * into the product key someone could have watched; re-reading the reference data every ten minutes
 * would buy nothing but a few megabytes of churn.
 */
const resolver = loadResolver();
const cadence = {
  refreshMs: Number(process.env['REFRESH_MS'] ?? DEFAULT_CADENCE.refreshMs),
  discoverMs: Number(process.env['DISCOVER_MS'] ?? DEFAULT_CADENCE.discoverMs),
};

const controller = new AbortController();
process.on('SIGINT', () => {
  console.log('\nstopping after the current pass…');
  controller.abort();
});

console.log(
  `watching ${retailers.map((r) => r.name).join(', ')} · refresh ${cadence.refreshMs / 60_000}min · discover ${cadence.discoverMs / 3_600_000}h`
);

await runForever(
  {
    retailers,
    readSnapshot,
    writeSnapshot,
    appendEvents,
    onEvents: async (events) => {
      // The payload is printed as well as sent. A handset that is not registered, an Expo outage,
      // or simply nobody watching this product must not make a restock invisible to whoever is
      // watching the terminal — and when it does go out, stdout shows what the lock screen showed.
      const notifications = notificationsFor(events);
      if (notifications.length === 0) return;
      for (const n of notifications) {
        console.log(`  PUSH  ${n.title}\n        ${n.body}  →  ${n.deepLink}`);
      }
      console.log(`        ${describe(await dispatch(events, { resolver }))}`);
    },
    log: (m) => console.log(`[${new Date().toISOString()}] ${m}`),
  },
  controller.signal,
  cadence
);

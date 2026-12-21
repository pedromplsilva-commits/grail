/**
 * Dev server for the API and the web client it feeds.
 *
 *   npm run dev            # http://localhost:4317
 *
 * Serves whatever the last watch pass left in `data/`. If that is nothing, every endpoint answers
 * with an empty feed rather than an error — run `npm run watch-once:dry` to seed it from the 26
 * real SKUs the spike captured.
 *
 * `web/` is served from the same origin as `/api/*`, so the web prototype fetches its own server:
 * no second port, one command to run the whole thing. The Expo app is a separate origin (Metro's
 * port on web, no origin at all on device), which is why `/api/*` answers with a wildcard CORS
 * header.
 *
 * This is the only place the write routes are bound to real files. `handle` takes them as functions
 * so a test can exercise a watch without a `data/` directory existing at all.
 */

import { networkInterfaces } from 'node:os';

import { createServer } from '../src/api/server.ts';
import { putMatch } from '../src/matching/matches.ts';
import { readDevices, registerDevice, setArrivals } from '../src/notify/devices.ts';
import { loadResolver, loadRomanised } from '../src/reference/load.ts';
import { readEvents, readSnapshot } from '../src/watch/store.ts';
import { clearWatch, setWatch, watchesFor } from '../src/watch/watchlist.ts';

const port = Number(process.env['PORT'] ?? 4317);

// Built once. Its indexes never change, and its `matches` lookup re-reads `data/matches.json`
// whenever that file does — so a match written through the API is live on the next feed build
// rather than on the next restart.
const resolver = loadResolver();

/**
 * The address a phone on the same Wi-Fi can actually reach.
 *
 * `localhost` is useless from a handset, and the whole point of this screen is that it is a phone
 * screen — DESIGN.md fixes two cards per row and a thumb-reachable pill nav, and neither is
 * something a desktop browser can honestly tell you about. Printing the LAN URL is the difference
 * between testing the design and testing a narrow window.
 */
function lanAddress(): string | null {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address;
    }
  }
  return null;
}

createServer({
  readSnapshot,
  readEvents,
  resolver,
  romanised: loadRomanised(),
  store: {
    list: (device) => watchesFor(device),
    set: (device, key, kind, at) => setWatch(device, key, kind, at),
    clear: (device, key) => clearWatch(device, key),
    register: (token, device, at) => registerDevice(token, device, at),
    setArrivals: (device, on) => setArrivals(device, on),
    arrivals: (device) => readDevices().some((d) => d.device === device && d.arrivals === true),
    match: (listing, printRun, setIds, device, observedTitle) => {
      const result = putMatch({ listing, printRun, setIds, device, observedTitle }, (run, setId) =>
        resolver.indexes[run].setById(setId) !== undefined
      );
      return result.ok ? { ok: true } : { ok: false, reason: result.reason };
    },
  },
}).listen(port, () => {
  const lan = lanAddress();
  console.log(`pokemon-tcg-watcher on http://localhost:${port}`);
  if (lan) console.log(`  phone  http://${lan}:${port}  (same Wi-Fi)`);
  console.log('  web    /');
  console.log('  read   /health  /api/feed  /api/collections  /api/products/:key  /api/sets  /api/events  /api/queue');
  console.log('  write  POST /api/devices  GET|PUT|DELETE /api/watches  GET|PUT /api/arrivals  POST /api/matches/:listing  (x-device-id header)');
});

/**
 * One full watch pass, run from the command line.
 *
 *   node scripts/watch-once.ts            # crawl continente, diff, report
 *   node scripts/watch-once.ts --dry-run  # replay the spike's captured catalogue; no network, no writes
 *
 * Crawling continente takes a few minutes: the sitemap index fans out to six ~4 MB product
 * sitemaps, and every product request waits 1.5s behind the one before it. That interval is the
 * price of staying inside what continente's robots.txt sanctions, and it is not negotiable here.
 *
 * The snapshot in `data/snapshot.json` is what makes the next pass able to tell a restock from a
 * product that has simply always been in stock. Delete it and the next pass is a cold start: it
 * reseeds and deliberately reports nothing.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Fetched, RetailerProduct } from '../src/domain/types.ts';
import { buildFeed } from '../src/feed/feed.ts';
import { politeHttp } from '../src/ingest/http.ts';
import { allRetailers } from '../src/ingest/retailers.ts';
import { describe, dispatch } from '../src/notify/dispatch.ts';
import { loadResolver, loadRomanised } from '../src/reference/load.ts';
import { applyCrawl, isAlertable } from '../src/watch/changes.ts';
import { appendEvents, readSnapshot, writeSnapshot } from '../src/watch/store.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Replays the 26 live SKUs the spike captured, so the pass can be exercised without the network. */
function replayFixture(): Fetched[] {
  const file = join(root, 'test', 'fixtures', 'continente-live.json');
  const products = JSON.parse(readFileSync(file, 'utf8')) as RetailerProduct[];
  return products.map((product) => ({ state: 'live', product }));
}

const dryRun = process.argv.includes('--dry-run');
const now = new Date().toISOString();

async function crawlAll(): Promise<Fetched[]> {
  const out: Fetched[] = [];
  const http = politeHttp();
  // Sequential, like the watch loop: retailers have separate rate limits but share one connection,
  // and the point of the polite interval is to look like a single visitor.
  for (const retailer of allRetailers(http)) out.push(...(await retailer.discover()));
  return out;
}

const fetched = dryRun ? replayFixture() : await crawlAll();
const { snapshot, events } = applyCrawl(readSnapshot(), fetched, now);

// A dry run reads state but never writes it. The fixture is a frozen August catalogue, so folding
// it in would stamp a fresh `takenAt` on stale stock and leave the next real pass diffing against a
// rehearsal — the flag exists to exercise the pass, not to overwrite what the pass is about.
if (!dryRun) {
  writeSnapshot(snapshot);
  appendEvents(events, now);
}

const counts = { live: 0, delisted: 0, 'no-product': 0 };
for (const r of fetched) counts[r.state] += 1;

console.log(`\ncrawled ${fetched.length}  live ${counts.live}  delisted ${counts.delisted}  no-product ${counts['no-product']}`);

// The feed exactly as the API will serve it, so the two can never drift.
console.log('\nfeed');
for (const section of buildFeed(snapshot, loadResolver(), loadRomanised()).sections) {
  const date = section.releaseDate ?? '          ';
  const name = section.latinName ? `${section.latinName}  ${section.label}` : section.label;
  console.log(`  ${String(section.items.length).padStart(3)}  ${date}  ${name}`);
}

const alerts = events.filter(isAlertable);
console.log(`\n${events.length} change(s), ${alerts.length} alertable`);
for (const e of events) {
  console.log(`  ${isAlertable(e) ? 'ALERT ' : '      '}${e.kind.padEnd(12)} ${e.state.title}`);
}

/**
 * Push, last, and never on a dry run — replaying the fixture against a cold snapshot reports all 26
 * products as new listings, and a rehearsal that wakes every handset at once is worse than no
 * rehearsal. The pass has already written its state by this point, so a push failure loses the
 * notification but not the crawl.
 *
 * Since the watch button, most alertable passes push to nobody: dispatch resolves each event to a
 * product and finds no one watching it. The summary line says so explicitly rather than printing a
 * bare zero that reads like a bug.
 */
if (!dryRun && alerts.length > 0) {
  console.log(`\n${describe(await dispatch(alerts, { resolver: loadResolver() }))}`);
}

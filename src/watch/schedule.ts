import type { Fetched } from '../domain/types.ts';
import type { Retailer } from '../ingest/retailer.ts';
import { applyCrawl, isAlertable } from './changes.ts';
import type { ChangeEvent, Snapshot } from './changes.ts';

/**
 * The watch loop, and the cadence question the brief flagged as an open risk.
 *
 * The brief: *"hourly to daily — fine for new listings, possibly inadequate for restocks."* The
 * spike turned that into arithmetic. Two facts decide it:
 *
 *   - A product check is **one request** (a 302 settles delisting, a 200 carries the page), so a
 *     refresh of ~52 products at the polite 1.5s interval takes about **80 seconds**.
 *   - Discovery is **six ~4 MB sitemap files**, and nothing about a newly listed product is urgent
 *     enough to pay that on the same clock.
 *
 * So the loop runs two cadences against one snapshot: refresh known URLs often, discover rarely.
 * Restocks — the thing that sells out in minutes — ride the fast one.
 */

export type Cadence = {
  /** Re-check every known product URL. Default 10 minutes. */
  refreshMs: number;
  /** Walk the sitemap for URLs never seen before. Default 6 hours. */
  discoverMs: number;
};

export const DEFAULT_CADENCE: Cadence = {
  refreshMs: 10 * 60_000,
  discoverMs: 6 * 60 * 60_000,
};

export type WatchDeps = {
  /**
   * Every retailer being watched, read in array order.
   *
   * One snapshot spans all of them — keys are already `retailer:sku` and change detection compares
   * a product against its own previous state, so two retailers cannot interfere. What they must not
   * share is the *reading*, which is why a pass routes each URL to its owner.
   */
  retailers: readonly Retailer[];
  readSnapshot: () => Snapshot | null;
  writeSnapshot: (snapshot: Snapshot) => void;
  appendEvents: (events: readonly ChangeEvent[], at: string) => void;
  /**
   * Awaited, so a pass is not finished until whatever it triggered is. Push is the caller here, and
   * leaving it in flight would let the next pass start mid-delivery — and, worse, let the loop sleep
   * on a pass whose notifications had not actually gone out.
   */
  onEvents?: (events: readonly ChangeEvent[]) => void | Promise<void>;
  now?: () => string;
  log?: (message: string) => void;
};

/** URLs worth re-checking. A delisted product is still checked — delistings get reversed. */
export function knownUrls(snapshot: Snapshot | null): string[] {
  return Object.values(snapshot?.products ?? {}).map((p) => p.url);
}

/**
 * Splits known URLs between the retailers that can read them.
 *
 * A URL no retailer claims is dropped rather than guessed at. That happens when a retailer is taken
 * out of the array while its products are still in the snapshot, and `applyCrawl` leaves an
 * unreached product's previous state untouched — so dropping it reads as "no news", which is the
 * truth, instead of a wave of false delistings the moment a retailer is disabled.
 */
export function routeUrls(
  retailers: readonly Retailer[],
  urls: readonly string[]
): Map<Retailer, string[]> {
  const byRetailer = new Map<Retailer, string[]>();
  for (const url of urls) {
    const owner = retailers.find((r) => r.owns(url));
    if (!owner) continue;
    const bucket = byRetailer.get(owner);
    if (bucket) bucket.push(url);
    else byRetailer.set(owner, [url]);
  }
  return byRetailer;
}

/**
 * One pass. `kind` picks which cadence ran; the result is folded in identically either way, so a
 * refresh and a discovery cannot disagree about what a change means.
 *
 * Retailers are read one after another, never concurrently: each has its own rate limit, but they
 * are all one outbound connection and the point of the polite interval is to look like one visitor.
 * One retailer failing must not cost the others their pass, so a throw is caught per retailer — the
 * snapshot then folds in whatever did come back, and the missing retailer's products keep the state
 * they had.
 */
export async function runPass(
  kind: 'refresh' | 'discover',
  deps: WatchDeps
): Promise<{ fetched: Fetched[]; events: ChangeEvent[] }> {
  const now = (deps.now ?? (() => new Date().toISOString()))();
  const previous = deps.readSnapshot();

  // A refresh with nothing to refresh would silently do nothing forever, so fall back to discovery.
  const urls = knownUrls(previous);
  const discovering = kind === 'discover' || urls.length === 0;
  const work: Array<[Retailer, () => Promise<Fetched[]>]> = discovering
    ? deps.retailers.map((r) => [r, () => r.discover()])
    : [...routeUrls(deps.retailers, urls)].map(([r, own]) => [r, () => r.refresh(own)]);

  const fetched: Fetched[] = [];
  let failed = 0;
  for (const [retailer, run] of work) {
    try {
      fetched.push(...(await run()));
    } catch (error) {
      failed++;
      deps.log?.(`${retailer.name} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // Every retailer down is a failed pass, not a pass that found nothing. Folding it in would stamp
  // a fresh `takenAt` on a snapshot nothing was read into; throwing leaves the snapshot exactly as
  // it was and lets the loop try again on the next tick.
  if (failed > 0 && failed === work.length) throw new Error(`all ${failed} retailer(s) failed`);

  const { snapshot, events } = applyCrawl(previous, fetched, now);
  deps.writeSnapshot(snapshot);
  deps.appendEvents(events, now);
  if (events.length > 0) await deps.onEvents?.(events);

  const alerts = events.filter(isAlertable).length;
  deps.log?.(`${kind}: ${fetched.length} fetched, ${events.length} change(s), ${alerts} alertable`);
  return { fetched, events };
}

/**
 * Runs until the signal aborts.
 *
 * Passes never overlap: the next delay is measured from the end of the previous pass, not its
 * start. A refresh that runs long because a retailer is slow must not stack a second crawl on top
 * of the first — that is how a polite crawler turns into an impolite one.
 */
export async function runForever(
  deps: WatchDeps,
  signal: AbortSignal,
  cadence: Cadence = DEFAULT_CADENCE
): Promise<void> {
  let lastDiscover = 0;
  /** Per retailer, the catalogue marker as of the last pass that looked. */
  const stamps = new Map<string, string>();

  while (!signal.aborted) {
    // Two reasons to discover, and the cheap one is the point.
    //
    // The timer alone meant a six-hour blind spot: the 30th-anniversary line was listed, sold out
    // and gone before the loop next looked, and no alerting change could have caught it because
    // nothing had been fetched. So first ask the retailers whether their catalogue moved — for
    // continente that is a 3.4 KB sitemap index against ~17 MB of children — and discover on the
    // answer. The timer stays as a floor, for a retailer that cannot answer and for the case where
    // a stamp is stale or wrong; without it a bad signal would mean never discovering again.
    let moved = false;
    for (const retailer of deps.retailers) {
      if (!retailer.catalogueStamp) continue;
      const stamp = await retailer.catalogueStamp();
      if (stamp === null) continue;
      if (stamps.get(retailer.name) !== stamp) {
        // The first pass of a process has nothing to compare against. Treat that as moved: a
        // fresh start should look, not wait out the floor on a catalogue it has never seen.
        moved = true;
        stamps.set(retailer.name, stamp);
      }
    }

    const due = moved || Date.now() - lastDiscover >= cadence.discoverMs;
    const kind = due ? 'discover' : 'refresh';
    if (due) lastDiscover = Date.now();

    try {
      await runPass(kind, deps);
    } catch (error) {
      // A failed pass is not a reason to stop watching. The snapshot is untouched, so the next
      // pass sees the same previous state and simply tries again.
      deps.log?.(`${kind} failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    if (signal.aborted) return;
    await wait(cadence.refreshMs, signal);
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
    function done(): void {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
  });
}

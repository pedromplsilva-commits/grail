/**
 * Who asked to hear about what.
 *
 * **This reverses the broadcast rule** (operator decision 2026-10-06). Until now every registered
 * handset got every alertable change, because the audience was operator-sized and the catalogue was
 * 26 products. The operator asked for a watch button and chose *"watch filters alerts"*: you are
 * notified about products you watched, and about nothing else. Silence is the default, and a
 * restock on a box you never opened now passes unseen. That is the point — an alert that fires for
 * everything is an alert nobody reads, and the brief's whole promise is that a notification means
 * something.
 *
 * **Watches are keyed by product, not by listing.** `src/watch/changes.ts` emits events keyed
 * `retailer:sku`, because a SKU is only unique within its retailer. A person does not watch a SKU,
 * they watch *a box*: the thing the feed shows, keyed `printRun:setId:formatId`. Mapping one to the
 * other is `src/notify/dispatch.ts`'s job and it needs the feed to do it. Storing the product key
 * here is what makes "a **new retailer** has it in stock" expressible at all — a second shop
 * listing the same box is a new `retailer:sku` nobody could have watched in advance.
 *
 * **A device id is not an account.** It is an opaque value the app generates once per install and
 * sends with its writes; there is no password behind it and the server cannot tell two callers
 * apart. Anyone who learned one could read or change that install's watch list, which is why the
 * only thing stored against it is which boxes a handset cares about — no name, no email, no history
 * of what anybody bought. When accounts exist this file is what they replace.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const WATCHES_PATH = join(root, 'data', 'watches.json');

/**
 * The two things a person can ask for, and they are deliberately not the same ask.
 *
 * - `updates` — the Watch button. Everything that happens to this product: it came back in stock, a
 *   shop that did not carry it now does, the cheapest price moved.
 * - `restock` — the Notify-when-available button, offered only while the product is out of stock
 *   everywhere. One moment, once: it is buyable again. No price traffic, because someone who cannot
 *   buy the thing has no use for knowing it got cheaper.
 *
 * `updates` strictly contains `restock`: a restock reaches both. The split exists so that asking
 * the smaller question does not sign you up for the larger one.
 */
export type WatchKind = 'updates' | 'restock';

export type Watch = {
  /** Opaque per-install id. See the note above on what this is and is not. */
  device: string;
  /** A product key — `printRun:setId:formatId`. Never a `retailer:sku`. */
  key: string;
  kind: WatchKind;
  at: string;
};

type WatchFile = { watches: Watch[] };

/**
 * 128 bits of hex, which is what `crypto.randomUUID()` gives once the dashes are stripped.
 *
 * Validated rather than trusted because this string is used as a map key and lands in a file on
 * disk: without a shape, a caller could send a megabyte, or a path, or an empty string that would
 * quietly collect every anonymous write into one shared watch list.
 */
const DEVICE_ID = /^[0-9a-f]{32}$/;

export const isDeviceId = (value: string): boolean => DEVICE_ID.test(value);

export function readWatches(path: string = WATCHES_PATH): Watch[] {
  try {
    return (JSON.parse(readFileSync(path, 'utf8')) as WatchFile).watches;
  } catch {
    // Absent is the normal state before anybody watches anything, not an error.
    return [];
  }
}

function writeWatches(watches: readonly Watch[], path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const note =
    'Who asked to hear about what. Keyed by product (printRun:setId:formatId), never by listing. ' +
    'A device id is an opaque per-install value, not an account.';
  writeFileSync(path, `${JSON.stringify({ note, watches }, null, 2)}\n`);
}

/** Everything one install is watching, newest first — the order "Your watched products" shows. */
export function watchesFor(device: string, path: string = WATCHES_PATH): Watch[] {
  return readWatches(path)
    .filter((w) => w.device === device)
    .sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Record a watch, replacing whatever this device had on this product.
 *
 * Replace rather than append: the two kinds are alternatives, so a device holding both would be a
 * state the buttons cannot produce and the UI could not draw. Unlike an alias — which is permanent
 * because other code assumes its meaning never changes — a watch is one person's preference about
 * their own notifications, and changing your mind about it has to be as cheap as making it.
 */
export function setWatch(
  device: string,
  key: string,
  kind: WatchKind,
  at: string,
  path: string = WATCHES_PATH
): Watch {
  const watch: Watch = { device, key, kind, at };
  const rest = readWatches(path).filter((w) => !(w.device === device && w.key === key));
  writeWatches([...rest, watch], path);
  return watch;
}

/** Un-watch. Returns false when there was nothing to remove, so a stray tap is not reported as one. */
export function clearWatch(device: string, key: string, path: string = WATCHES_PATH): boolean {
  const watches = readWatches(path);
  const kept = watches.filter((w) => !(w.device === device && w.key === key));
  if (kept.length === watches.length) return false;
  writeWatches(kept, path);
  return true;
}

/**
 * Which installs asked to hear about this product, for a change of the given severity.
 *
 * `restock: true` reaches both kinds; anything else reaches only the devices that asked for
 * everything. This is the one place the containment between the kinds is enforced, so dispatch
 * cannot get it subtly wrong per event type.
 */
export function devicesWatching(
  key: string,
  options: { restock: boolean },
  path: string = WATCHES_PATH
): string[] {
  return readWatches(path)
    .filter((w) => w.key === key && (options.restock || w.kind === 'updates'))
    .map((w) => w.device);
}

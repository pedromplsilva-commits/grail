import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ChangeEvent, Snapshot } from './changes.ts';

/**
 * On-disk state, shared by the watch pass that writes it and the API that reads it.
 *
 * Two flat JSON files, deliberately. v1 watches two retailers and a few dozen SKUs; a database
 * would be infrastructure to maintain in exchange for nothing measurable. The shape here is a
 * key-value map and an append-only log, which is what a real store would hold anyway.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DATA = join(root, 'data');

export const SNAPSHOT_PATH = join(DATA, 'snapshot.json');
export const EVENTS_PATH = join(DATA, 'events.json');

/** An event as stored: the event itself plus when the pass that produced it ran. */
export type StoredEvent = ChangeEvent & { at: string };

/**
 * How many events the log keeps. The feed reads recent history; nothing reads deep history, and
 * an unbounded log on a cron job is a disk leak waiting to happen.
 */
const MAX_EVENTS = 2000;

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

/** Null when no pass has ever run — the caller must treat that as a cold start, not as an outage. */
export function readSnapshot(): Snapshot | null {
  return readJson<Snapshot | null>(SNAPSHOT_PATH, null);
}

export function writeSnapshot(snapshot: Snapshot): void {
  writeJson(SNAPSHOT_PATH, snapshot);
}

/** Newest first. */
export function readEvents(): StoredEvent[] {
  return readJson<StoredEvent[]>(EVENTS_PATH, []);
}

export function appendEvents(events: readonly ChangeEvent[], at: string): StoredEvent[] {
  if (events.length === 0) return readEvents();
  const stored = [...events.map((e) => ({ ...e, at })), ...readEvents()].slice(0, MAX_EVENTS);
  writeJson(EVENTS_PATH, stored);
  return stored;
}

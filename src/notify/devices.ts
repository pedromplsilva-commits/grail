/**
 * Which handsets to push to, and which install each one is.
 *
 * **This file used to argue against a registration endpoint, and that argument is now spent.** It
 * said the server was read-only on purpose, that `POST /api/devices` would trade that property for
 * convenience, and that at operator scale `npm run devices -- add <token>` was correct. The watch
 * button (operator decision 2026-10-06) ends it: a watch is written by the person who wants it, so
 * the server takes unauthenticated writes either way, and once it does, hand-registering the token
 * that those writes have to be *delivered* to is ceremony protecting nothing. The CLI stays, for
 * the operator's own handset and for repair.
 *
 * **A token is not an identity; `device` is.** Push tokens rotate — a reinstall, a restore, an OS
 * migration all issue a new one — so a watch list keyed on the token would be silently emptied by
 * events the user experiences as nothing happening. The app generates an opaque id once and keeps
 * it; the token is a delivery address that hangs off it and may be replaced at any time. That is
 * also why registration is an upsert on `device` rather than an append: the second token a handset
 * reports replaces its first, instead of leaving a dead address in the register forever.
 *
 * The list is also written *back* after a pass: Expo reports tokens whose app was uninstalled, and
 * a sender that keeps pushing to them gets rate-limited.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isPushToken } from './transport.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const DEVICES_PATH = join(root, 'data', 'devices.json');

export type Device = {
  token: string;
  /** When it was registered. Only useful when working out which handset a stale token belonged to. */
  addedAt: string;
  /**
   * The install this token belongs to, when the app registered itself.
   *
   * Optional because the operator CLI cannot know it: a token pasted out of Preferences arrives
   * without one, and such a row can still be pushed to but cannot be matched to a watch list. Under
   * "watch filters alerts" that means it hears nothing until the app registers properly — correct,
   * and `npm run devices -- list` says so rather than leaving it a mystery.
   */
  device?: string;
  /**
   * This install wants to hear about products appearing at a shop for the first time.
   *
   * It lives on the install rather than in `watches.json` because it is the one alert that cannot
   * be product-scoped: a watch names a box, and the whole point here is the box is one nobody has
   * seen yet. See the `arrivals` note in `src/watch/watchlist.ts`.
   *
   * Absent means off. Silence stays the default — "watch filters alerts" (2026-10-06) is not
   * repealed by this, only completed.
   */
  arrivals?: boolean;
};

export function readDevices(path: string = DEVICES_PATH): Device[] {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Device[];
  } catch {
    // Absent is the normal state before the first handset registers, not an error.
    return [];
  }
}

function write(devices: readonly Device[], path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(devices, null, 2)}\n`);
}

export function deviceTokens(path: string = DEVICES_PATH): string[] {
  return readDevices(path).map((d) => d.token);
}

/** Where to push, for installs that asked to hear about something. Order is not meaningful. */
export function tokensForDevices(devices: readonly string[], path: string = DEVICES_PATH): string[] {
  const wanted = new Set(devices);
  return readDevices(path)
    .filter((d) => d.device !== undefined && wanted.has(d.device))
    .map((d) => d.token);
}

/**
 * Register a handset. Returns false for a malformed token or one already present — re-registering
 * is the normal case, because the app has no way to know whether the operator already added it.
 */
export function addDevice(token: string, at: string, path: string = DEVICES_PATH): boolean {
  if (!isPushToken(token)) return false;
  const devices = readDevices(path);
  if (devices.some((d) => d.token === token)) return false;
  write([...devices, { token, addedAt: at }], path);
  return true;
}

/**
 * Self-registration from the app: this install is reachable at this token, as of now.
 *
 * An upsert on `device`, not an append, so a rotated token replaces the install's old one instead
 * of accumulating addresses that no longer ring. A row the operator added by hand for the same
 * token is *adopted* — given the device id rather than duplicated — because otherwise the operator
 * doing the right thing early would cost the user a double notification forever.
 */
export function registerDevice(
  token: string,
  device: string,
  at: string,
  path: string = DEVICES_PATH
): boolean {
  if (!isPushToken(token)) return false;
  const devices = readDevices(path);
  const kept = devices.filter((d) => d.device !== device && d.token !== token);
  const existing = devices.find((d) => d.device === device || d.token === token);
  write(
    [
      {
        token,
        addedAt: existing?.addedAt ?? at,
        device,
        // Carried over for the same reason as `addedAt`: tokens rotate on reinstall, restore and
        // OS migration, and a preference the person set would otherwise disappear on an event
        // they never see. Omitted entirely when off, so the file stays readable.
        ...(existing?.arrivals === true ? { arrivals: true } : {}),
      },
      ...kept,
    ],
    path
  );
  return true;
}

/**
 * Turn new-arrival alerts on or off for one install. Returns false when the install is unknown.
 *
 * Unknown is the ordinary case for a handset that has not finished push registration — a browser,
 * a simulator — and the caller reports it rather than creating a row with nowhere to deliver.
 */
export function setArrivals(device: string, on: boolean, path: string = DEVICES_PATH): boolean {
  const devices = readDevices(path);
  const found = devices.find((d) => d.device === device);
  if (!found) return false;
  write(
    devices.map((d) => {
      if (d.device !== device) return d;
      // Rebuilt without the key rather than set to `undefined`: `exactOptionalPropertyTypes` is on,
      // and "absent" is the state the type actually models for off.
      const { arrivals: _was, ...rest } = d;
      return on ? { ...rest, arrivals: true } : rest;
    }),
    path
  );
  return true;
}

/** Push addresses for every install that asked to hear about first sightings. */
export function tokensForArrivals(path: string = DEVICES_PATH): string[] {
  return readDevices(path)
    .filter((d) => d.arrivals === true)
    .map((d) => d.token);
}

/** Drop tokens Expo reported as dead. Returns how many were actually removed. */
export function removeDevices(tokens: readonly string[], path: string = DEVICES_PATH): number {
  const drop = new Set(tokens);
  const devices = readDevices(path);
  const kept = devices.filter((d) => !drop.has(d.token));
  if (kept.length !== devices.length) write(kept, path);
  return devices.length - kept.length;
}

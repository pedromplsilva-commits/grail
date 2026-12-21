/**
 * Where this install looks for the server, when the build-time answer is wrong.
 *
 * **Why this exists at all.** A standalone build has no Metro to ask, so the address is baked in
 * with `EXPO_PUBLIC_API_URL` when the APK is built. That is fine until the address changes — and
 * it does: the watcher Mac is given its address by a router, and this project saw it move from
 * `192.168.68.101` to `.104` inside a fortnight. Without this, every move means a fresh cloud
 * build and a reinstall to change one string. With it, the APK outlives the address.
 *
 * **Deliberately not in Preferences' main flow.** Nobody should have to think about this on a good
 * day, and a wrong value here breaks the whole app. It sits at the bottom, under its own heading,
 * phrased as a repair rather than a setting.
 *
 * Stored unvalidated beyond a shape check: the server it points at may not exist yet, may be a
 * hostname rather than an IP, and may be `https` once there is a real server. The app finding out
 * by failing to reach it is a better answer than this file guessing which of those is legitimate.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'ptw.server-url';

/** `http://host`, `http://host:port`, or the https forms. No path — every call appends its own. */
const SHAPE = /^https?:\/\/[^\s/]+$/;

let cached: string | null | undefined;

/** The stored override, or null when the build-time address should be used. */
export async function serverUrl(): Promise<string | null> {
  if (cached !== undefined) return cached;
  const stored = await AsyncStorage.getItem(KEY);
  cached = stored !== null && SHAPE.test(stored) ? stored : null;
  return cached;
}

/**
 * Point this install somewhere else, or pass an empty string to go back to the built-in address.
 *
 * Returns false for something that is not an address. The caller shows that rather than storing a
 * value that would make every request fail with a message about the wrong thing.
 */
export async function setServerUrl(url: string): Promise<boolean> {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (trimmed === '') {
    cached = null;
    await AsyncStorage.removeItem(KEY);
    return true;
  }
  // A bare address is the likeliest thing to be typed from the watcher's own window, and
  // rejecting it over a missing scheme would be pedantry.
  const withScheme = /^https?:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`;
  if (!SHAPE.test(withScheme)) return false;
  cached = withScheme;
  await AsyncStorage.setItem(KEY, withScheme);
  return true;
}

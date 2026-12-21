/**
 * Who this install is, as far as the server is concerned.
 *
 * **Not an account and not a person.** It is 128 random bits, generated the first time the app
 * needs one and kept on the device. The server stores watch lists against it and nothing else — no
 * name, no email, no record of what anybody bought. See `src/watch/watchlist.ts` for the other end
 * of the same argument.
 *
 * **Why an id at all, rather than the push token.** A push token is a delivery address and it
 * rotates: a reinstall, a restore or an OS migration issues a new one. A watch list keyed on it
 * would be silently emptied by events the user experiences as nothing happening. It also does not
 * exist at all on web or in a simulator, and watching a product has to work there — it is how the
 * product is demonstrated before push is even configured.
 *
 * **Deliberately not `expo-secure-store`.** The Keychain is for secrets, and this is not one:
 * knowing it buys you the ability to see and change which Pokémon boxes one handset is watching.
 * Storing it in the Keychain would also survive uninstall on iOS, so a user who removed the app to
 * get rid of it would come back carrying the same id.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'ptw.device-id';

/** The shape the server validates against — 32 lowercase hex characters. Keep the two in step. */
const SHAPE = /^[0-9a-f]{32}$/;

function mint(): string {
  // `crypto.getRandomValues` is available in Hermes and on web. Spelled out rather than using
  // `randomUUID`, which is not in Hermes, and rather than `Math.random`, which is not random
  // enough to keep two installs from colliding into each other's watch lists.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Held in memory after the first read so a screen can ask for it without an await turning into a
 * frame of missing UI every time.
 */
let cached: string | null = null;

export async function deviceId(): Promise<string> {
  if (cached) return cached;
  const stored = await AsyncStorage.getItem(KEY);
  // A stored value that no longer fits the shape is replaced rather than sent: the server would
  // reject it, and the user would see a watch button that silently never works.
  const id = stored !== null && SHAPE.test(stored) ? stored : mint();
  if (id !== stored) await AsyncStorage.setItem(KEY, id);
  cached = id;
  return id;
}

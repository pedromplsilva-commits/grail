/**
 * Getting this handset a push token, and getting that token to the operator.
 *
 * **Why the token is shown rather than posted.** The server is read-only by design — see
 * `src/notify/devices.ts` — so there is no registration endpoint to call. v1 registration is:
 * the token appears in Preferences, the operator adds it with `npm run devices -- add <token>`.
 * Awkward at operator scale, correct at operator scale, and replaced by an authenticated endpoint
 * the moment the audience is larger than that.
 *
 * **Three things can stop a token existing, and they are different failures.** Notifications can be
 * denied; a simulator or a browser has no push service to register with; and an Expo push token is
 * issued against an EAS project, which this app does not have configured yet. Each gets its own
 * state so Preferences can say which one happened instead of showing an unexplained blank.
 */

import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export type PushToken =
  | { state: 'checking' }
  | { state: 'ready'; token: string }
  | { state: 'denied' }
  /** A simulator, or the web build. Remote push needs real push hardware behind it. */
  | { state: 'unsupported' }
  /** No EAS project id in the app config, so Expo has nothing to issue a token against. */
  | { state: 'no-project' }
  | { state: 'error'; message: string };

/**
 * Expo puts the id in different places depending on how the app was built, and reads it from the
 * config rather than a constant so a build cannot disagree with the project it was made for.
 */
const projectId = (): string | undefined =>
  Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

/**
 * Android delivers nothing without a channel, and a channel created lazily on first notification
 * inherits defaults — including a low importance that suppresses the heads-up banner. A restock
 * notification that does not interrupt is a notification the reader finds hours later.
 */
export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('restocks', {
    name: 'Back in stock',
    description: 'A product you watched is buyable again, or its price moved.',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
  });
  // Separate, so Android's own settings can silence one without the other. These are different
  // kinds of interruption: a restock is about a box you chose, an arrival is news about the shop.
  // The in-app toggle turns arrivals off entirely; this lets someone keep them and just turn the
  // noise down, which is a different wish.
  await Notifications.setNotificationChannelAsync('arrivals', {
    name: 'New in shops',
    description: 'Something has been listed for the first time.',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: 'default',
  });
}

export async function getPushToken(): Promise<PushToken> {
  if (Platform.OS === 'web' || !Device.isDevice) return { state: 'unsupported' };

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return { state: 'denied' };

  const id = projectId();
  if (!id) return { state: 'no-project' };

  try {
    await ensureAndroidChannel();
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    return { state: 'ready', token: data };
  } catch (error) {
    return { state: 'error', message: (error as Error).message };
  }
}

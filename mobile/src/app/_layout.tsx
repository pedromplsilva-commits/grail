/**
 * Navigation is a plain stack. `index` is the launcher — the app's one fork between its two halves,
 * Watcher and Centering — with everything else pushed on top of whichever half was picked.
 *
 * The feed used to be the root; it moved to `watcher` when the launcher was added, so every
 * `router.replace('/watcher')` fallback below is "back to the feed", not "back to the launcher". A
 * notification still encodes the feed as the bare sentinel `'/'` (see `productRoute` below) — that
 * is a wire-format detail the server knows nothing about app-side routing, so the mapping from `'/'`
 * to wherever the feed actually lives stays entirely on this side.
 *
 * There is no tab bar inside the watcher half. The four-item pill nav in the mocks was removed on
 * 2026-09-30; collection filtering is reached from the chip strip in the feed header, and
 * preferences from the profile button in the app bar. Watch list and the operator
 * match-confirmation queue currently have no route — noted in EXPERIENCE.md rather than given an
 * invented home here.
 *
 * `centering` and `portfolio` are a later, separate addition — a card-grading tool bolted onto the
 * watcher, reachable both from the launcher and from a menu button next to the profile button
 * inside the watcher (see `watcher.tsx`'s `MenuSheet`). Neither is covered by DESIGN.md/EXPERIENCE.md,
 * which is why they don't try to match a spine that says nothing about them.
 *
 * This file also owns what a notification does, because both halves of that — how it behaves while
 * the app is open, and where a tap lands — have to be set before any screen mounts.
 */

import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { registerPushToken } from '../api';
import { getPushToken } from '../push';
import { color } from '../theme';

/** Remote push is native-only; the web target exists to verify layout and behaviour, not delivery. */
const PUSH = Platform.OS !== 'web';

/**
 * Show the banner even with the app open. The default is to suppress it, on the reasoning that a
 * user looking at the app does not need telling — but the feed they are looking at is a list of
 * everything, and a restock is the one row that just became urgent. Suppressing it would hide the
 * only moment the product exists for.
 */
if (PUSH) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Where a tap goes.
 *
 * A notification payload is input from outside the app, so this matches the one route a
 * notification is allowed to name rather than handing the router whatever string arrived. That is
 * structural, not a convention: there is no retailer URL in the payload to follow, so a tap can
 * only ever land on the in-app product screen, where the stock claim is qualified by when we
 * last looked.
 */
type TapRoute = { pathname: '/product/[key]'; params: { key: string } } | { pathname: '/watcher' };

function productRoute(data: unknown): TapRoute | null {
  const link = (data as { deepLink?: unknown } | null)?.deepLink;
  if (typeof link !== 'string') return null;
  // The feed, for an alert about several products at once. A batched arrivals notification has no
  // single box to open, so it says so rather than picking one — and without this case it fell
  // through to `null`, which does not mean "go to the feed", it means *stay wherever you were*.
  // Tapping "10 new at Continente" would have left you on whichever product you last looked at.
  // The server still sends the bare sentinel '/' for this — it predates the launcher and the server
  // has no reason to know the feed moved, so the '/watcher' translation happens only here.
  if (link === '/') return { pathname: '/watcher' };
  const segment = /^\/product\/([^/]+)$/.exec(link)?.[1];
  return segment ? { pathname: '/product/[key]', params: { key: decodeURIComponent(segment) } } : null;
}

/**
 * Its own component because `useLastNotificationResponse` throws outright on web, and a hook cannot
 * be skipped in place. `PUSH` is constant for the life of the app, so mounting this conditionally
 * does not make hook order vary.
 */
function NotificationTapRouter() {
  const router = useRouter();
  // Covers a cold start from a tap as well as a tap while running: Expo replays the response that
  // launched the app, which a plain listener registered after launch would miss.
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    const route = productRoute(response?.notification.request.content.data);
    if (route) router.push(route);
  }, [response, router]);

  return null;
}

/**
 * Tells the server where this install can be reached, at launch.
 *
 * **This used to happen only on the Preferences screen**, which meant a person could install the
 * app, grant notifications, watch a dozen products and never hear anything — the server had no
 * address for them, and nothing in the app said so. Registration belongs at startup because the
 * thing it enables (being told) is the point of the app, not a setting.
 *
 * Silent on failure, deliberately. There is no token on web or in a simulator, permission may not
 * be granted yet, and the server may be unreachable — none of which the person opening the app can
 * act on. Preferences is where the state of all three is actually reported.
 */
function PushRegistrar() {
  useEffect(() => {
    void (async () => {
      const token = await getPushToken();
      if (token.state === 'ready') await registerPushToken(token.token).catch(() => {});
    })();
  }, []);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {PUSH ? <NotificationTapRouter /> : null}
      {PUSH ? <PushRegistrar /> : null}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: color.page },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="watcher" />
        <Stack.Screen name="product/[key]" />
        <Stack.Screen name="preferences" options={{ presentation: 'modal' }} />
        <Stack.Screen name="centering" />
        <Stack.Screen name="portfolio" />
      </Stack>
    </SafeAreaProvider>
  );
}

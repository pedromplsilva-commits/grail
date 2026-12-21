/**
 * The only place a retailer URL is ever opened.
 *
 * Two things hold here, and both are load-bearing:
 *
 * 1. **A human tap, always.** This function is called from an `onPress` and from nowhere else.
 *    Nothing schedules it, retries it, prefetches it, or calls it on mount. The retailers we read
 *    are mostly small shops; automated traffic to their product pages, multiplied by every install,
 *    is a cost they never agreed to carry.
 *
 * 2. **Out of the app, not into a wrapper.** `Linking.openURL` hands off to the system browser
 *    rather than an in-app web view. EXPERIENCE.md § Surfaces is explicit that the retailer handoff
 *    is "outside the app… the retailer's own page, session and basket" and that "the app does not
 *    follow the user past this boundary". An embedded browser would be following them, and it would
 *    put the purchase in a cookie jar that is not the one the user actually shops in.
 */

import { Linking } from 'react-native';

export async function openBuyUrl(buyUrl: string): Promise<void> {
  // A retailer URL that will not open is a dead end the user cannot act on, but it is not worth an
  // alert either — they can still see the product. Fail quietly and leave them where they were.
  const supported = await Linking.canOpenURL(buyUrl);
  if (!supported) return;
  await Linking.openURL(buyUrl);
}

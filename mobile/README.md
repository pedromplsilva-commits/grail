# Pokémon TCG Watcher — phone app

The Expo / React Native client. Same code runs on iOS, Android and the web; `src/app` holds the
routes, `src/theme.ts` transcribes the DESIGN.md tokens, and `src/api.ts` talks to the server in
the repository root.

This is a real native app, not a web page in a shell. Nothing here is a WebView.

## The one thing to understand first

**The server runs on your Mac.** There is no hosted backend. The app is only useful when

1. the API is running (`node scripts/serve.ts` from the repo root, port 4317), and
2. the phone is on the same Wi-Fi as the Mac.

Neither survives a reboot or a long sleep, and your Mac's address changes when the router
reissues its lease — so the URL you used yesterday is often wrong today. When the phone says it
cannot find anything, run this from the repo root before assuming the app is broken:

```bash
npm run phone
```

It reports whether the API and Metro are up, starts the API if that is the only thing missing,
and prints the `exp://` URL for today's address.

Every option below inherits that. An app that works away from your desk needs the API deployed
somewhere reachable, which is a separate decision — the crawler currently runs on a schedule on
your machine, so moving it is not just a hosting change.

## Running it

### On your phone, today — Expo Go

The fastest route, and it needs no Xcode, no Android SDK and no account.

1. Install **Expo Go** from the App Store or Play Store.
2. From this directory: `npx expo start`
3. Scan the QR code. iOS: the Camera app. Android: the scanner inside Expo Go.

No QR to hand — because Metro is already running from somewhere else, or the terminal showing it
is gone? `npm run phone` in the repo root prints the `exp://` URL, and Expo Go takes it under
**Enter URL manually**.

The app finds the API by itself here — `baseUrl()` in `src/api.ts` reads the host from the Metro
bundler's own address, so whatever machine served the JS is the machine it calls. Change networks
and it keeps working, with no IP to edit.

Push notifications do not work this way; see below.

### In a browser

```bash
npx expo start --web
```

Useful for quick checks, and it is how most of this app was verified. It is not a substitute for
holding it in your hand — touch targets and scroll behaviour only tell the truth on a phone.

## Making an installable app

Neither native toolchain is installed on this Mac — `xcode-select` points at Command Line Tools,
and there is no Android SDK or JDK. So `npx expo run:ios` and `npx expo run:android` will not work
until you install Xcode (~10 GB) or Android Studio. **EAS builds in the cloud instead and needs
neither.**

```bash
npm install -g eas-cli      # or: npx eas-cli@latest <command>
npx eas-cli@latest login    # a free Expo account
npx eas-cli@latest init     # writes extra.eas.projectId into app.json
```

`eas.json` is already written with three profiles.

### Android — free, and the one to start with

```bash
EXPO_PUBLIC_API_URL=http://$(ipconfig getifaddr en0):4317 \
  npx eas-cli@latest build --profile preview --platform android
```

Produces an APK you download and install directly. No Play Store, no fee.

`EXPO_PUBLIC_API_URL` is baked in at build time, because a standalone build has no Metro to ask.
It is deliberately **not** committed to `eas.json`: a hardcoded LAN IP goes stale the moment your
router hands out a different lease, and that is exactly the failure `baseUrl()` was written to
avoid. Pass it per build.

**Prefer to build against the server, not your Mac.** A build pointed at a LAN address only works
at home and breaks on the next DHCP lease; one pointed at the deployed API keeps working anywhere
and never needs rebuilding for an address change. See [`../deploy/DEPLOY.md`](../deploy/DEPLOY.md),
then use that URL here. Build against the LAN only to try something before the server exists.

If it is wrong or missing, the app throws on its first request with a message naming the fix,
rather than silently failing against `localhost` — which on a phone means the phone itself.

### iOS — needs a paid Apple Developer account

Installing on a physical iPhone requires the **Apple Developer Program, $99/year**, for the
provisioning profile. There is no free path to a long-lived install on your own device without
Xcode; with Xcode, free provisioning gives a 7-day sideload that must be re-signed weekly.

Enrol at <https://developer.apple.com/programs/> first — approval is usually hours but can take
days, so start it before you need it. Then:

```bash
npx eas-cli@latest build --profile preview --platform ios
```

EAS asks for your Apple ID, creates the bundle ID `com.goncalosilva.tcgwatcher` in your account,
and generates the signing certificate and provisioning profile for you. **Let it** — hand-managing
certificates is the single most painful part of iOS distribution and EAS does it correctly.

One thing to know: a `preview` (ad-hoc) build only installs on devices registered to your account.
Register your iPhone first, or the download will fail at install with an unhelpful error:

```bash
npx eas-cli@latest device:create      # then open the link on the iPhone
```

Until the account is live, Expo Go is the honest answer for iOS.

## Push notifications

Not working yet, and not because of a bug in this app.

Expo's own setup guide tests push against a **development build**, and the token needs a
`projectId` — an EAS project UUID — which only exists once you run `eas init`. `src/push.ts`
already reads it from `Constants.expoConfig.extra.eas.projectId` and degrades quietly when absent,
which is why the rest of the app works without it.

On iOS the push credentials also require the paid Apple Developer account above.

Everything up to the send is implemented and tested. The send itself has never been observed.

## Config worth knowing

| Where | What |
| --- | --- |
| `app.json` → `ios.bundleIdentifier` / `android.package` | `com.goncalosilva.tcgwatcher`. Change before any store submission; changing it after an install makes a *separate* app. |
| `app.json` → `userInterfaceStyle` | Pinned `light`. DESIGN.md has a full dark palette that is not built yet — see the note at the top of `src/theme.ts`. |
| `assets/images/` | **Still Expo's placeholder artwork.** The icon on your home screen and the splash will be the default Expo mark until real assets replace them. |

## Checks

```bash
npx tsc --noEmit    # types
npx expo-doctor     # config and dependency health — currently 21/21
npx expo lint       # lint
```

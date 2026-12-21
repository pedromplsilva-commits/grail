/**
 * Preferences.
 *
 * Notification permission, the route back to the OS, and **the list of products this install asked
 * to hear about**.
 *
 * The brief keeps watched retailers and alerted collections as operator-level configuration until
 * accounts exist, so there is deliberately no retailer toggle and no per-collection alert picker
 * here — EXPERIENCE.md Open Question 10, settled 2026-09-30. Watched *products* are a different
 * thing and now belong to the user: since watch-filtering (operator decision 2026-10-06) this list
 * is the complete and only answer to "what will ever reach me", which is why it lives here, under
 * the permission switch that decides whether any of it arrives at all.
 *
 * Every rule below comes from EXPERIENCE.md § Notification Permission:
 *
 * - The action is **Open Settings**, never "Allow notifications". iOS shows the authorization
 *   dialog once per install and Android permanently denies `POST_NOTIFICATIONS` after two refusals,
 *   so a button promising to turn them on would be a button that cannot do what it says. The only
 *   exception is the not-yet-asked state, where the prompt genuinely can still be triggered.
 * - Permission is re-read on every foreground, not cached at launch, because the user changes it
 *   outside the app. Granting in Settings and swiping back must show the granted row immediately.
 * - No alert colours. `alert-loud-surface` and `alert-badge` belong to restocks; a permission state
 *   is not an emergency and borrowing them would devalue the thing the palette protects.
 */

import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  clearWatch,
  fetchArrivals,
  fetchWatches,
  registerPushToken,
  setArrivals,
  type Watch,
} from '../api';
import { euro, shopCount } from '../format';
import { getPushToken, type PushToken } from '../push';
import { serverUrl, setServerUrl } from '../server';
import { color, rounded, space, type, MIN_TAP } from '../theme';

type Permission = 'granted' | 'denied' | 'undetermined' | 'unknown';

/**
 * Why the token is still on screen now that the app registers itself: it is the one piece of state
 * that explains a silent phone when everything else looks right, and reading it back to whoever
 * runs the watcher is the only way to tell "we never got your address" from "nothing restocked".
 * Shown only once permission is granted — before that there is nothing to register, and a code
 * block under a "turn on notifications" prompt would read as a second, harder instruction.
 */
const tokenCopy: Record<Exclude<PushToken['state'], 'ready'>, string> = {
  checking: 'Checking…',
  // Reachable only in the moment between granting permission and the re-read finishing.
  denied: 'Checking…',
  unsupported: 'This device can’t receive push notifications. Remote push needs a real phone — a simulator or a browser has no push service behind it.',
  'no-project': 'This build has no Expo project ID, so it can’t be issued a push token yet.',
  error: 'Couldn’t get a push token.',
};

export default function PreferencesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [permission, setPermission] = useState<Permission>('unknown');
  const [push, setPush] = useState<PushToken>({ state: 'checking' });
  /** `null` while loading. An empty array is a real answer and gets its own copy. */
  const [watches, setWatches] = useState<Watch[] | null>(null);
  const [arrivals, setArrivalsState] = useState<boolean | null>(null);
  const [serverDraft, setServerDraft] = useState('');
  const [serverSaved, setServerSaved] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const read = useCallback(async () => {
    const { status } = await Notifications.getPermissionsAsync();
    setPermission(status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined');
    const token = await getPushToken();
    setPush(token);
    // Sent on every foreground a token exists, not once at first grant. A token rotates, and the
    // server upserts on the install id, so re-sending the same one costs a request and changes
    // nothing — whereas missing a rotation costs the user every alert until they reinstall.
    // Failure is silent on purpose: the watch list is still readable and still correct, and an
    // error banner here would blame the user for a server that is merely down.
    if (token.state === 'ready') void registerPushToken(token.token).catch(() => {});
  }, []);

  const readWatches = useCallback(() => {
    fetchWatches()
      .then(({ watches: list }) => setWatches(list))
      .catch(() => setWatches([]));
  }, []);

  /**
   * The arrivals preference lives on the push registration, so it can only be read once this
   * install has one. A 409 is the expected answer before then, not an error worth showing.
   */
  const readArrivals = useCallback(() => {
    fetchArrivals()
      .then(({ arrivals: on }) => setArrivalsState(on))
      .catch(() => setArrivalsState(null));
  }, []);

  const toggleArrivals = useCallback(
    (next: boolean) => {
      // Optimistic, and reverted by the re-read if the server disagrees — the same bargain the
      // watch pills make.
      setArrivalsState(next);
      setArrivals(next).catch(() => readArrivals());
    },
    [readArrivals]
  );

  useEffect(() => setServerSaved(false), [serverDraft]);

  const saveServer = useCallback(async () => {
    const ok = await setServerUrl(serverDraft);
    setServerError(ok ? null : 'That does not look like an address. Try http://192.168.1.10:4317');
    if (!ok) return;
    setServerSaved(true);
    // Everything on this screen was fetched from the old address, so re-ask all of it.
    void read();
    readWatches();
    readArrivals();
  }, [serverDraft, read, readWatches, readArrivals]);

  useEffect(() => {
    void serverUrl().then((u) => setServerDraft(u ?? ''));
  }, []);

  useEffect(() => {
    void read();
    readWatches();
    readArrivals();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void read();
        // Re-read on return: a watch set on the detail screen, or a product that sold out while
        // the app was backgrounded, both change what this list should say.
        readWatches();
        readArrivals();
      }
    });
    return () => sub.remove();
  }, [read, readWatches, readArrivals]);

  /**
   * Removed optimistically, and put back if the server disagrees.
   *
   * Nothing else on this screen would show the failure, so the row reappearing is the error
   * message. That is better than a toast: the thing the user wanted gone is visibly still there.
   */
  const unwatch = useCallback((key: string) => {
    setWatches((before) => (before ?? []).filter((w) => w.key !== key));
    clearWatch(key).catch(readWatches);
  }, [readWatches]);

  // **This copy used to promise every restock.** It could, while the watcher pushed to every
  // registered handset. Watch-filtering (operator decision 2026-10-06) made that false, and a
  // permission screen that overstates what it will send is the one place a user cannot catch the
  // lie — they would read the silence as the feature working.
  const copy = {
    granted: {
      title: 'Notifications on',
      body: 'You’ll hear about the products you’ve watched, and nothing else.',
      action: null,
    },
    denied: {
      title: 'Notifications off',
      body: 'Watching a product won’t reach you. Pokémon stock in Portugal sells out in minutes — without notifications you’ll only see a restock if you happen to open the app while it’s still there.',
      action: 'Open Settings' as const,
    },
    undetermined: {
      title: 'Turn on notifications',
      body: 'Restocks sell out in minutes. A notification is the only way you’ll hear about one while it’s still buyable — and you’ll only get them for products you’ve watched.',
      action: 'Turn on notifications' as const,
    },
    unknown: { title: 'Checking…', body: '', action: null },
  }[permission];

  const onAction = async () => {
    if (permission === 'undetermined') {
      await Notifications.requestPermissionsAsync();
      await read();
      return;
    }
    await Linking.openSettings();
  };

  return (
    <View style={s.root}>
      <View style={[s.bar, { paddingTop: insets.top + space[2] }]}>
        <Text style={s.h1}>Preferences</Text>
        <Pressable
          onPress={() => router.back()}
          style={s.closeBtn}
          accessibilityRole="button"
          accessibilityLabel="Close preferences"
        >
          <Text style={s.closeGlyph}>✕</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + space[5] }]}>
        <Text style={s.sectionLabel}>NOTIFICATIONS</Text>

        <View style={s.card}>
          <View style={s.statusRow}>
            <View
              style={[
                s.dot,
                permission === 'granted' ? s.dotOn : permission === 'unknown' ? s.dotUnknown : s.dotOff,
              ]}
            />
            <Text style={s.statusTitle}>{copy.title}</Text>
          </View>
          {copy.body ? <Text style={s.statusBody}>{copy.body}</Text> : null}

          {copy.action ? (
            <Pressable
              style={s.action}
              onPress={() => void onAction()}
              accessibilityRole="button"
              accessibilityLabel={copy.action}
              accessibilityHint={
                permission === 'denied' ? 'Opens this app’s notification settings' : undefined
              }
            >
              <Text style={s.actionText}>{copy.action}</Text>
            </Pressable>
          ) : null}
        </View>

        {permission === 'granted' ? (
          <>
            <Text style={s.sectionLabel}>THIS DEVICE</Text>
            <View style={s.card}>
              {push.state === 'ready' ? (
                <>
                  <Text style={s.statusBody}>
                    This phone is registered for alerts. Send this to whoever runs the watcher only
                    if something you watched should have reached you and didn’t.
                  </Text>
                  {/* Selectable so it can be long-pressed and copied without pulling in a clipboard
                      dependency for one string. */}
                  <Text style={s.token} selectable accessibilityLabel="Push token for this device">
                    {push.token}
                  </Text>
                </>
              ) : (
                <Text style={s.statusBody}>
                  {push.state === 'error' ? `${tokenCopy.error} ${push.message}` : tokenCopy[push.state]}
                </Text>
              )}
            </View>
          </>
        ) : null}

        {/*
          The one alert that is not a watch, and the only place it can be switched on.

          A watch names a box. This names the moment a box first appears — which no watch can
          express, because nobody can watch something that has never been listed. The 30th
          anniversary line arrived as ten sold-out listings in one pass and reached nobody; this
          is the switch that would have caught it.

          Shown only once the install is registered for push: the preference hangs off that
          registration, and offering a toggle the server would refuse is worse than hiding it.
        */}
        {permission === 'granted' && push.state === 'ready' && arrivals !== null ? (
          <>
            <Text style={s.sectionLabel}>NEW IN SHOPS</Text>
            <Pressable
              style={s.card}
              onPress={() => toggleArrivals(!arrivals)}
              accessibilityRole="switch"
              accessibilityState={{ checked: arrivals }}
              accessibilityLabel="Tell me when something new appears"
              accessibilityHint="One message per launch, not one per product"
            >
              <View style={s.statusRow}>
                <View style={[s.dot, arrivals ? s.dotOn : s.dotOff]} />
                <Text style={s.statusTitle}>
                  {arrivals ? 'Telling you about new products' : 'Not telling you about new products'}
                </Text>
              </View>
              <Text style={s.statusBody}>
                {arrivals
                  ? 'When a shop lists something for the first time — a new set, a new box — you’ll hear once. A launch that arrives as ten products is one message, not ten, and it says how many you can actually buy.'
                  : 'A new set can appear and sell out before you open the app. This is the only alert you can’t get by watching a product, because the product doesn’t exist yet.'}
              </Text>
            </Pressable>
          </>
        ) : null}

        {/*
          Last, under its own heading, phrased as a repair rather than a setting.

          The address is baked in when the app is built, and the Mac running the watcher is given
          its address by a router that changes it — .101 to .104 inside a fortnight here. Without
          this field every one of those is a cloud rebuild and a reinstall to change one string.
          Nobody should need it on a good day, which is why it is at the bottom and says what it
          is for rather than just naming itself.
        */}
        <Text style={s.sectionLabel}>CAN’T REACH THE WATCHER?</Text>
        <View style={s.card}>
          <Text style={s.statusBody}>
            The address of the Mac running the watcher. It’s shown in the watcher’s own window.
            Only change this if the app has stopped finding it — usually because your router gave
            that Mac a different address.
          </Text>
          <TextInput
            style={s.serverInput}
            value={serverDraft}
            onChangeText={setServerDraft}
            placeholder="http://192.168.1.10:4317"
            placeholderTextColor={color.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Watcher address"
            onSubmitEditing={() => void saveServer()}
            returnKeyType="done"
          />
          <Pressable
            style={s.action}
            onPress={() => void saveServer()}
            accessibilityRole="button"
            accessibilityLabel="Save watcher address"
          >
            <Text style={s.actionText}>{serverSaved ? 'Saved' : 'Save address'}</Text>
          </Pressable>
          {serverError ? <Text style={s.serverError}>{serverError}</Text> : null}
        </View>

        <Text style={s.sectionLabel}>YOUR WATCHED PRODUCTS</Text>

        {/*
          The complete list of what can reach this phone, and the only place it can be seen whole.
          A watch is set one product at a time on a screen the user may never return to, so without
          this they would have no way to answer "what did I sign up for" short of opening every
          product they can remember.
        */}
        {watches === null ? (
          <View style={s.card}>
            <Text style={s.statusBody}>Loading…</Text>
          </View>
        ) : watches.length === 0 ? (
          <View style={s.card}>
            <Text style={s.statusBody}>
              Nothing yet. Open a product and tap Watch, and it’ll show up here. We don’t send
              alerts about anything you haven’t asked for.
            </Text>
          </View>
        ) : (
          <View style={s.list}>
            {watches.map((watch) => (
              <WatchRow
                key={watch.key}
                watch={watch}
                onOpen={() => router.push(`/product/${encodeURIComponent(watch.key)}`)}
                onRemove={() => unwatch(watch.key)}
              />
            ))}
          </View>
        )}

        {/*
          This line used to say the operator picked what was watched. That stopped being true the
          moment watching moved onto the product page — the user picks now. What is still operator
          decided is the narrower thing: which shops get checked at all.
        */}
        <Text style={s.footnote}>
          Which shops we check is set by the operator in this version. What you hear about is yours.
        </Text>
      </ScrollView>
    </View>
  );
}

/**
 * One watched product: what it is, whether it is buyable, and what kind of silence to expect.
 *
 * **The kind is spelled out, not shown as an icon.** "Watching" and "Notify when available" differ
 * only in which messages arrive, and a user who sees nothing for a week needs to be able to tell
 * which of the two they chose without guessing at a glyph.
 *
 * **`item` is null when the product has aged off the shelf.** The row stays rather than vanishing:
 * a watch the user set is still a watch, and quietly dropping it would look like the app had
 * forgotten. The server's answer is `null`, and the honest rendering of that is to say so.
 *
 * Stop is a separate target from the row, because the row navigates. A single control that both
 * opened and unsubscribed depending on where the finger landed is the wrong kind of surprise.
 */
function WatchRow({
  watch,
  onOpen,
  onRemove,
}: {
  watch: Watch;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const { item } = watch;
  const title = item?.title ?? 'No longer listed';
  const kind = watch.kind === 'restock' ? 'Telling you when it’s back' : 'New shops and price changes';

  return (
    <View style={s.watchRow}>
      <Pressable
        style={s.watchMain}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${item ? (item.stock === 'in-stock' ? 'In stock' : 'Out of stock') : 'No longer listed'}. ${kind}.`}
      >
        <Text style={s.watchTitle} numberOfLines={2}>
          {title}
        </Text>
        <View style={s.watchMeta}>
          {item ? (
            <>
              <Text style={item.stock === 'in-stock' ? s.watchStock : s.watchStockGone}>
                {item.stock === 'in-stock' ? 'In stock' : 'Out of stock'}
              </Text>
              <Text style={s.watchDim}>· {shopCount(item)}</Text>
              {item.priceEur === undefined ? null : (
                <Text style={s.watchDim}>· {euro(item.priceEur)}</Text>
              )}
            </>
          ) : (
            <Text style={s.watchDim}>No shop has listed it for a while</Text>
          )}
        </View>
        <Text style={s.watchKind}>{kind}</Text>
      </Pressable>
      <Pressable
        style={s.watchStop}
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={`Stop watching ${title}`}
      >
        <Text style={s.watchStopText}>Stop</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.page },

  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[5], paddingBottom: space[4], gap: space[4] },
  h1: { ...type.screenTitle, color: color.textHeading, flex: 1 },
  closeBtn: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  closeGlyph: { fontSize: 17, color: color.textHeading, fontWeight: '600' },

  body: { paddingHorizontal: space[5], gap: space[3] },
  sectionLabel: { ...type.rowMeta, color: color.groupHeader, paddingTop: space[2] },

  card: {
    backgroundColor: color.card,
    borderRadius: rounded.lg,
    borderWidth: 1,
    borderColor: color.borderChip,
    padding: space[5],
    gap: space[3],
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOn: { backgroundColor: color.stockAvailable },
  dotOff: { backgroundColor: color.stockGone },
  dotUnknown: { backgroundColor: color.borderControl },
  statusTitle: { ...type.rowTitle, fontSize: 15, color: color.textHeading },
  statusBody: { ...type.statusNote, fontSize: 12, color: color.textBody, lineHeight: 17 },

  action: {
    backgroundColor: color.accentAction,
    borderRadius: rounded.full,
    minHeight: MIN_TAP,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[5],
    alignSelf: 'flex-start',
  },
  actionText: { ...type.buttonPrimary, fontSize: 13, color: color.accentActionInk },

  serverInput: {
    // Monospaced for the same reason as the token below: this is an address, and a zero that
    // cannot be told from an O is a support problem.
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 13,
    color: color.textHeading,
    backgroundColor: color.page,
    borderRadius: rounded.sm,
    borderWidth: 1,
    borderColor: color.borderChip,
    paddingHorizontal: space[3],
    minHeight: MIN_TAP,
    marginTop: space[3],
    marginBottom: space[3],
  },
  serverError: { ...type.statusNote, fontSize: 12, color: color.alertBadge, marginTop: space[3] },
  token: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 11,
    lineHeight: 16,
    color: color.textHeading,
    backgroundColor: color.page,
    borderRadius: rounded.sm,
    borderWidth: 1,
    borderColor: color.borderChip,
    padding: space[3],
  },

  list: {
    backgroundColor: color.card,
    borderRadius: rounded.lg,
    borderWidth: 1,
    borderColor: color.borderChip,
    overflow: 'hidden',
  },
  watchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingLeft: space[5],
    paddingRight: space[3],
    borderBottomWidth: 1,
    borderBottomColor: color.dividerRow,
  },
  watchMain: { flex: 1, gap: 3, paddingVertical: space[4], minHeight: MIN_TAP, justifyContent: 'center' },
  watchTitle: { ...type.rowTitle, color: color.textHeading, lineHeight: 17 },
  watchMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  watchStock: { ...type.statusNote, fontSize: 11, color: color.stockAvailable },
  watchStockGone: { ...type.statusNote, fontSize: 11, color: color.stockGone },
  watchDim: { ...type.statusNote, fontSize: 11, color: color.textMuted },
  watchKind: { ...type.statusNote, fontSize: 10.5, color: color.textMuted },
  // Outlined and quiet. Unsubscribing is not the thing this screen wants you to do, and a filled
  // button beside every row would read as the recommendation.
  watchStop: {
    minHeight: MIN_TAP,
    paddingHorizontal: space[4],
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: rounded.full,
    borderWidth: 1,
    borderColor: color.borderControl,
  },
  watchStopText: { ...type.rowMeta, color: color.textBody, letterSpacing: 0.4 },

  footnote: { ...type.statusNote, color: color.textMuted, lineHeight: 14, paddingTop: space[2] },
});

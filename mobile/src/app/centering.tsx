/**
 * The card centering checker, embedded whole.
 *
 * This is the one deliberate exception to "nothing here is a WebView" (see `mobile/README.md`).
 * The checker is vendored verbatim from the `card-centering` project (source mirrored at the
 * project's own `centering-checker/`, which is the thing to diff against upstream when refreshing
 * this) — straightening, border detection, AI grading, card ID, the lot. Reimplementing it as
 * native screens was explicitly declined in favour of shipping the real thing.
 *
 * **Served from the filesystem, not a single inlined HTML string.** The upstream page now loads
 * `centering-core.js` through both a `<script src>` tag *and* a runtime `fetch()` (to build a
 * background Web Worker), and fetches an image (`damage-ref.jpg`) for its AI-review reference
 * sheet. Those only resolve against a real relative path, so this screen copies the vendored
 * `index.html` and `centering-core.js` (shipped as `centering-core.bin` — see `metro.config.js` for
 * why) into one directory on-device, under their real names, and points the WebView at that
 * directory's `index.html` over `file://`. That also means any future relative asset upstream adds
 * works without this screen changing, which a single concatenated HTML string could not promise.
 *
 * The upstream code already anticipates exactly this kind of embedding: `anaWorker()` checks
 * `location.protocol==='file:'` and skips the background-worker setup when true, falling back to
 * measuring on the main thread. Nothing is lost — the UI just doesn't get the "never freezes"
 * optimization in this embedding, where it wouldn't apply anyway.
 *
 * **One patch over the vendored copy**: the single `fetch('damage-ref.jpg')` call (for the AI
 * review reference sheet) has no `file:`-protocol guard upstream, and `fetch()` to a local file is
 * genuinely unreliable across WebView engines/versions in a way plain resource tags are not. The
 * bundled `index.html` has that one call rewritten to fetch an embedded `data:` URI instead of the
 * relative path — everything else is byte-identical to upstream. Diff against `centering-checker/`
 * at the project root (the unpatched mirror) to see exactly that one change.
 *
 * **Known gap: live camera scanning.** iOS's WKWebView does not support `getUserMedia` at all
 * inside an app (only Safari itself does), so "Scan with camera" won't open a live view there.
 * Upload / paste / drop all work unchanged. Not yet verified on Android, where WebView camera
 * support depends on permission wiring this screen does not add.
 */

import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { color, space, type, MIN_TAP } from '../theme';

/**
 * `expo-file-system`'s `File`/`Directory` are unimplemented stubs on web (they exist only to
 * `console.warn`), so the copy-to-a-real-directory trick native needs cannot run there at all —
 * and doesn't need to: a real website origin has none of `file://`'s restrictions, so the checker's
 * own relative `<script src>` and `fetch()` calls work unmodified against plain static files.
 * `public/centering-checker/` (copied verbatim into the web export by Expo's own `public/`
 * convention) is exactly that — the same vendored pair, under their real names, no `.bin` rename
 * needed since this path never goes through Metro's asset pipeline.
 */
async function checkerUri(): Promise<string> {
  if (Platform.OS === 'web') return '/centering-checker/index.html';
  return prepareCheckerDir();
}

async function prepareCheckerDir(): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const htmlAsset = Asset.fromModule(require('../../assets/centering-checker/index.html'));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const coreAsset = Asset.fromModule(require('../../assets/centering-checker/centering-core.bin'));
  await Promise.all([htmlAsset.downloadAsync(), coreAsset.downloadAsync()]);
  if (!htmlAsset.localUri || !coreAsset.localUri) {
    throw new Error('Could not resolve the bundled centering checker files');
  }

  const dir = new Directory(Paths.cache, 'centering-checker');
  dir.create({ idempotent: true });

  // Re-copied on every visit rather than cached: two small files, and it guarantees the served
  // copy always matches whatever this build of the app actually shipped — no stale-copy state.
  await new File(htmlAsset.localUri).copy(new File(dir, 'index.html'), { overwrite: true });
  await new File(coreAsset.localUri).copy(new File(dir, 'centering-core.js'), { overwrite: true });

  return new File(dir, 'index.html').uri;
}

export default function CenteringScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    checkerUri()
      .then((u) => {
        if (!cancelled) setUri(u);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load the checker');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <View style={s.root}>
      <View style={[s.bar, { paddingTop: insets.top + space[2] }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/watcher'))}
          style={s.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={s.backGlyph}>‹</Text>
        </Pressable>
        <Text style={s.barTitle}>Centering checker</Text>
      </View>

      {error ? (
        <View style={s.center}>
          <Text style={s.errorText}>{error}</Text>
        </View>
      ) : uri ? (
        <WebView
          source={{ uri }}
          style={s.flex}
          originWhitelist={['*']}
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
        />
      ) : (
        <View style={s.center}>
          <ActivityIndicator />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.page },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[5] },
  errorText: { ...type.statusNote, color: color.textBody, textAlign: 'center' },

  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    paddingHorizontal: space[5],
    paddingBottom: space[3],
    backgroundColor: color.page,
  },
  backBtn: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 24, color: color.textHeading },
  barTitle: { ...type.rowTitle, fontSize: 17, color: color.textHeading },
});

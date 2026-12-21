/**
 * The card centering checker, embedded whole.
 *
 * This is the one deliberate exception to "nothing here is a WebView" (see `mobile/README.md`).
 * The checker (vendored at `assets/centering-checker/`, source in the project's own
 * `centering-checker/`) is a complete, self-contained measuring tool — straightening, border
 * detection, PSA/BGS/SGC/CGC/TAG/ACE/Edge grading — with its own UI already built and tested.
 * Reimplementing it as native screens was explicitly declined in favour of shipping the real thing
 * now; see the session that added this screen for the trade-off.
 *
 * `bundle.html` is `index.html` with `centering-core.js` inlined, generated once (see the comment
 * at its own top) so the WebView loads a single file with no relative-path dependency.
 *
 * **Known gap: live camera scanning.** The page's "Scan with camera" button uses `getUserMedia`,
 * which iOS's WKWebView does not support inside an app (only in Safari itself) — so on iOS this
 * will not open a live camera view. Upload / paste / drop all work unchanged: take the photo in the
 * Camera app, then use the checker's own upload button to pick it from the photo library. This has
 * not been tried on Android, where WebView camera support depends on permission wiring this screen
 * does not yet add.
 */

import { WebView } from 'react-native-webview';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, space, type, MIN_TAP } from '../theme';

export default function CenteringScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={s.root}>
      <View style={[s.bar, { paddingTop: insets.top + space[2] }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={s.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={s.backGlyph}>‹</Text>
        </Pressable>
        <Text style={s.barTitle}>Centering checker</Text>
      </View>

      <WebView
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        source={require('../../assets/centering-checker/bundle.html')}
        style={s.flex}
        originWhitelist={['*']}
        allowFileAccess
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.page },
  flex: { flex: 1 },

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

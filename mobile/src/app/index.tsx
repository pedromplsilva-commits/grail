/**
 * The launcher: the app's one fork between its two halves.
 *
 * Watcher (restock/new-listing alerts) and Centering (the grading/measuring tool) are built and
 * maintained as separate things — Centering is vendored whole from the `card-centering` project,
 * see `centering.tsx` — and this screen is where picking between them lives now that the feed no
 * longer sits at the app root. Nothing here is shared state between the two; it's a fork, not a
 * dashboard.
 */

import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, rounded, space, type } from '../theme';

export default function LauncherScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={[s.root, { paddingTop: insets.top + space[5], paddingBottom: insets.bottom + space[5] }]}>
      <Text style={s.h1}>Grail</Text>
      <Text style={s.sub}>Two tools, one app.</Text>

      <View style={s.tiles}>
        <Pressable
          style={[s.tile, s.tileDark]}
          onPress={() => router.push('/watcher')}
          accessibilityRole="button"
          accessibilityLabel="Open Watcher"
        >
          <View style={s.glyph}>
            <Text style={s.glyphText}>◱</Text>
          </View>
          <Text style={s.tileTitleDark}>Watcher</Text>
          <Text style={s.tileBodyDark}>
            Restock and new-listing alerts for sealed Pokémon TCG product at Portuguese retailers.
          </Text>
        </Pressable>

        <Pressable
          style={[s.tile, s.tileLight]}
          onPress={() => router.push('/centering')}
          accessibilityRole="button"
          accessibilityLabel="Open Centering"
        >
          <View style={[s.glyph, s.glyphLight]}>
            <Text style={s.glyphText}>⟡</Text>
          </View>
          <Text style={s.tileTitleLight}>Centering</Text>
          <Text style={s.tileBodyLight}>
            Measure a card's borders and get a centering-grade estimate before sending it off.
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.page, paddingHorizontal: space[5], justifyContent: 'center' },
  h1: { ...type.screenTitle, fontSize: 34, color: color.textHeading, textAlign: 'center' },
  sub: { ...type.screenSubtitle, color: color.textMuted, textAlign: 'center', marginTop: space[2], marginBottom: space[5] },

  tiles: { gap: space[4] },
  tile: { borderRadius: rounded.xl, padding: space[5], gap: space[2], minHeight: 140, justifyContent: 'flex-end' },
  tileDark: { backgroundColor: color.accentAction },
  tileLight: { backgroundColor: color.card, borderWidth: 1, borderColor: color.borderChip },

  glyph: {
    width: 40,
    height: 40,
    borderRadius: rounded.md,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space[2],
  },
  glyphLight: { backgroundColor: color.priceContainer },
  glyphText: { fontSize: 18, color: color.textHeading },

  tileTitleDark: { ...type.collectionName, fontSize: 20, color: color.accentActionInk },
  tileBodyDark: { ...type.statusNote, fontSize: 12.5, color: 'rgba(255,255,255,0.72)', lineHeight: 17 },
  tileTitleLight: { ...type.collectionName, fontSize: 20, color: color.textHeading },
  tileBodyLight: { ...type.statusNote, fontSize: 12.5, color: color.textMuted, lineHeight: 17 },
});

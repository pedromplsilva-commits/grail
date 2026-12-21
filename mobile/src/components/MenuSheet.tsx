/**
 * The app bar's menu: two destinations outside the watcher feed itself — the centering checker and
 * the portfolio of cards waiting to be graded. Neither is part of the watch/alert domain DESIGN.md
 * and EXPERIENCE.md cover, so this sheet gives them a home without reintroducing the pill nav that
 * was removed from the feed on 2026-09-30 (see `_layout.tsx`) — it is a menu reached from one
 * button, not a persistent tab bar.
 */

import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, rounded, space, type, MIN_TAP } from '../theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  onCentering: () => void;
  onPortfolio: () => void;
};

export function MenuSheet({ visible, onClose, onCentering, onPortfolio }: Props) {
  const insets = useSafeAreaInsets();

  const go = (action: () => void) => {
    onClose();
    action();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close menu" />
      <View style={[s.sheet, { paddingBottom: insets.bottom + space[4] }]}>
        <View style={s.grabber} />

        <Pressable
          style={s.row}
          onPress={() => go(onCentering)}
          accessibilityRole="button"
          accessibilityLabel="Centering checker"
        >
          <View style={s.glyph}>
            <Text style={s.glyphText}>⟡</Text>
          </View>
          <View style={s.flex}>
            <Text style={s.rowTitle}>Centering</Text>
            <Text style={s.rowMeta}>Measure a card's borders and get a grading estimate</Text>
          </View>
          <Text style={s.chevron}>›</Text>
        </Pressable>

        <Pressable
          style={s.row}
          onPress={() => go(onPortfolio)}
          accessibilityRole="button"
          accessibilityLabel="My portfolio"
        >
          <View style={s.glyph}>
            <Text style={s.glyphText}>▣</Text>
          </View>
          <View style={s.flex}>
            <Text style={s.rowTitle}>My portfolio</Text>
            <Text style={s.rowMeta}>Cards you're keeping aside to send for grading</Text>
          </View>
          <Text style={s.chevron}>›</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(20,22,28,0.34)' },
  sheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: space[5],
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#DFE3EC',
    alignSelf: 'center',
    marginTop: space[2],
    marginBottom: space[2],
  },

  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    paddingVertical: space[4],
    minHeight: MIN_TAP,
    borderBottomWidth: 1,
    borderBottomColor: color.dividerRow,
  },
  glyph: {
    width: 38,
    height: 38,
    borderRadius: rounded.md,
    backgroundColor: color.priceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyphText: { fontSize: 17, color: color.textHeading },
  rowTitle: { ...type.rowTitle, fontSize: 15, color: color.textHeading },
  rowMeta: { ...type.statusNote, fontSize: 11.5, color: color.textMuted, marginTop: 2, lineHeight: 15 },
  chevron: { color: color.textMuted, fontSize: 16 },
});

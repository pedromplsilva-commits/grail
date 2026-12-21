/**
 * My portfolio: cards this install is keeping aside to send for grading.
 *
 * A manually-added, local-only list — see `portfolio.ts`. Deliberately not tied into the watcher's
 * feed, matches or watch data: those are about shops having stock, and a card waiting to be graded
 * is usually one already bought.
 */

import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { since } from '../format';
import { addCard, loadPortfolio, removeCard, type PortfolioCard } from '../portfolio';
import { color, rounded, space, type, MIN_TAP } from '../theme';

export default function PortfolioScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  /** `null` while loading, matching Preferences' watches list. */
  const [cards, setCards] = useState<PortfolioCard[] | null>(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');

  const refresh = useCallback(() => {
    void loadPortfolio().then(setCards);
  }, []);

  useEffect(refresh, [refresh]);

  const add = useCallback(async () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const trimmedNote = note.trim();
    const next = await addCard(trimmedName, trimmedNote || null);
    setCards(next);
    setName('');
    setNote('');
  }, [name, note]);

  const remove = useCallback(async (id: string) => {
    setCards((before) => (before ?? []).filter((c) => c.id !== id));
    await removeCard(id);
  }, []);

  const now = Date.now();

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
        <Text style={s.barTitle}>My portfolio</Text>
      </View>

      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + space[5] }]}>
        <Text style={s.sectionLabel}>ADD A CARD</Text>
        <View style={s.card}>
          <TextInput
            style={s.input}
            value={name}
            onChangeText={setName}
            placeholder="Card name"
            placeholderTextColor={color.textMuted}
            returnKeyType="next"
            accessibilityLabel="Card name"
          />
          <TextInput
            style={s.input}
            value={note}
            onChangeText={setNote}
            placeholder="Note — set, condition, who's grading it (optional)"
            placeholderTextColor={color.textMuted}
            returnKeyType="done"
            onSubmitEditing={() => void add()}
            accessibilityLabel="Note"
          />
          <Pressable
            style={[s.action, !name.trim() && s.actionDisabled]}
            disabled={!name.trim()}
            onPress={() => void add()}
            accessibilityRole="button"
            accessibilityLabel="Add to portfolio"
          >
            <Text style={s.actionText}>Add to portfolio</Text>
          </Pressable>
        </View>

        <Text style={s.sectionLabel}>WAITING TO BE GRADED</Text>

        {cards === null ? (
          <View style={s.card}>
            <Text style={s.statusBody}>Loading…</Text>
          </View>
        ) : cards.length === 0 ? (
          <View style={s.card}>
            <Text style={s.statusBody}>
              Nothing yet. Add a card above, then use Centering to measure its borders before it
              goes off to a grader.
            </Text>
          </View>
        ) : (
          <View style={s.list}>
            {cards.map((c) => (
              <View key={c.id} style={s.row}>
                <View style={s.flex}>
                  <Text style={s.rowTitle} numberOfLines={2}>
                    {c.name}
                  </Text>
                  {c.note ? (
                    <Text style={s.rowNote} numberOfLines={2}>
                      {c.note}
                    </Text>
                  ) : null}
                  <Text style={s.rowMeta}>Added {since(c.addedAt, now)} ago</Text>
                </View>
                <Pressable
                  style={s.checkBtn}
                  onPress={() => router.push('/centering')}
                  accessibilityRole="button"
                  accessibilityLabel={`Check centering for ${c.name}`}
                >
                  <Text style={s.checkBtnText}>Check</Text>
                </Pressable>
                <Pressable
                  style={s.removeBtn}
                  onPress={() => void remove(c.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${c.name} from portfolio`}
                >
                  <Text style={s.removeBtnText}>✕</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.page },
  flex: { flex: 1 },

  bar: { flexDirection: 'row', alignItems: 'center', gap: space[4], paddingHorizontal: space[5], paddingBottom: space[4] },
  backBtn: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 24, color: color.textHeading },
  barTitle: { ...type.screenTitle, fontSize: 20, color: color.textHeading },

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
  statusBody: { ...type.statusNote, fontSize: 12, color: color.textBody, lineHeight: 17 },

  input: {
    minHeight: MIN_TAP,
    borderWidth: 1,
    borderColor: color.borderChip,
    borderRadius: rounded.sm,
    paddingHorizontal: space[3],
    backgroundColor: color.page,
    ...type.rowTitle,
    color: color.textHeading,
  },
  action: {
    backgroundColor: color.accentAction,
    borderRadius: rounded.full,
    minHeight: MIN_TAP,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[5],
    alignSelf: 'flex-start',
  },
  actionDisabled: { opacity: 0.4 },
  actionText: { ...type.buttonPrimary, fontSize: 13, color: color.accentActionInk },

  list: {
    backgroundColor: color.card,
    borderRadius: rounded.lg,
    borderWidth: 1,
    borderColor: color.borderChip,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingLeft: space[5],
    paddingRight: space[3],
    paddingVertical: space[4],
    minHeight: MIN_TAP,
    borderBottomWidth: 1,
    borderBottomColor: color.dividerRow,
  },
  rowTitle: { ...type.rowTitle, color: color.textHeading },
  rowNote: { ...type.statusNote, fontSize: 11.5, color: color.textBody, marginTop: 2 },
  rowMeta: { ...type.rowMeta, color: color.textMuted, marginTop: 4 },
  checkBtn: {
    minHeight: MIN_TAP,
    paddingHorizontal: space[4],
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: rounded.full,
    backgroundColor: color.priceContainer,
  },
  checkBtnText: { ...type.rowMeta, color: color.textBody, letterSpacing: 0.4 },
  removeBtn: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  removeBtnText: { fontSize: 15, color: color.textMuted },
});

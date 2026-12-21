/**
 * The collection filter, two levels deep in a single sheet.
 *
 * Series first, sets second, because a flat list of 161 sets cannot be scanned on a phone. All 21
 * English series are listed whether or not they currently hold stock — EXPERIENCE.md Q17 settles
 * this: an empty series has to read as "nothing here right now", which a hidden row cannot say.
 *
 * Modal depth stays at one. EXPERIENCE.md: "Nothing stacks two sheets deep" — level 2 replaces
 * level 1 inside the same sheet rather than opening a second one.
 *
 * **Selection is multi-set and deferred.** EXPERIENCE.md § Component Patterns is specific on all
 * four halves of this: a series row is not itself selectable (you drill in and pick sets), level 2
 * multi-selects, selections accumulate *across* series into a chip tray, and `Apply` is what commits
 * — "dismissing without applying discards". So the sheet edits a draft and the feed only learns
 * about it on Apply. An earlier build here single-selected and committed on tap; that was simpler
 * and wrong, because it made "watch Chaos Rising and Pitch Black" unsayable, which is the ordinary
 * case for a collector.
 *
 * `Clear` and the pinned "All collections" row are not the same control and both are required.
 * Clear empties the draft and leaves the sheet open, so the user can start a new selection; All
 * collections is the escape hatch, and it commits and dismisses in one tap.
 */

import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CollectionRow } from '../api';
import { setDate } from '../format';
import { color, rounded, space, type, MIN_TAP } from '../theme';

type Props = {
  visible: boolean;
  collections: CollectionRow[];
  /** Applied set ids. Empty means "All collections". */
  selected: string[];
  onClose: () => void;
  onApply: (setIds: string[]) => void;
};

export function CollectionsSheet({ visible, collections, selected, onClose, onApply }: Props) {
  const [drilled, setDrilled] = useState<CollectionRow | null>(null);
  const [draft, setDraft] = useState<string[]>(selected);
  const [query, setQuery] = useState('');
  const insets = useSafeAreaInsets();

  // Opening re-reads the applied filter, so a previous dismissal cannot leak an uncommitted draft
  // into the next session of the sheet. Keyed on `visible` alone: re-syncing on `selected` would
  // undo the draft the moment Apply lands.
  useEffect(() => {
    if (!visible) return;
    setDraft(selected);
    setDrilled(null);
    setQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  /** Set id → label, across every series, so the chip tray can name a set from another drill-down. */
  const labels = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of collections) {
      if (row.sets.length === 0) map.set(row.id, row.label);
      for (const set of row.sets) map.set(set.id, set.latinName ?? set.label);
    }
    return map;
  }, [collections]);

  const toggle = (id: string) =>
    setDraft((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const apply = (ids: string[]) => {
    setDrilled(null);
    setQuery('');
    onApply(ids);
  };

  const series = collections.filter((c) => c.kind === 'series');
  const holding = collections.filter((c) => c.count > 0).length;

  // Level 2's search narrows the rows of the current series only — it is not a product search and
  // it does not reach across series. EXPERIENCE.md § Component Patterns, Set search field.
  const needle = query.trim().toLowerCase();
  const visibleSets = (drilled?.sets ?? []).filter(
    (set) =>
      needle === '' ||
      set.label.toLowerCase().includes(needle) ||
      (set.latinName ?? '').toLowerCase().includes(needle)
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close collections" />
      <View style={[s.sheet, { paddingBottom: insets.bottom }]}>
        <View style={s.grabber} />

        <View style={s.bar}>
          {drilled ? (
            <Pressable
              onPress={() => {
                setDrilled(null);
                setQuery('');
              }}
              style={s.barBtn}
              accessibilityRole="button"
              accessibilityLabel="Back to all collections"
            >
              <Text style={s.barBtnText}>‹</Text>
            </Pressable>
          ) : null}
          <View style={s.barTitles}>
            <Text style={s.sheetTitle}>{drilled ? drilled.label : 'Collections'}</Text>
            <Text style={s.sheetSub}>
              {drilled
                ? `${drilled.sets.length} sets with stock`
                : `${series.length} series · ${holding} holding stock`}
            </Text>
          </View>
          <Pressable onPress={onClose} style={s.barBtn} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={s.barBtnText}>✕</Text>
          </Pressable>
        </View>

        {/*
          The tray sits above the list at both levels, not only inside the series it was filled
          from — it is the only place the selection is legible once it spans more than one series.
        */}
        {draft.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.tray}
            keyboardShouldPersistTaps="handled"
          >
            {draft.map((id) => (
              <Pressable
                key={id}
                style={s.trayChip}
                onPress={() => toggle(id)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${labels.get(id) ?? id} from the filter`}
              >
                <Text style={s.trayChipText}>{labels.get(id) ?? id}</Text>
                <Text style={s.trayChipX}>✕</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {drilled ? (
          <View style={s.searchWrap}>
            <TextInput
              style={s.search}
              value={query}
              onChangeText={setQuery}
              placeholder={`Search ${drilled.label} sets`}
              placeholderTextColor={color.textMuted}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              accessibilityLabel={`Search sets in ${drilled.label}`}
            />
          </View>
        ) : null}

        <ScrollView contentContainerStyle={s.list} keyboardShouldPersistTaps="handled">
          {drilled ? null : (
            <Pressable
              style={s.allRow}
              onPress={() => apply([])}
              accessibilityRole="button"
              accessibilityLabel="All collections, everything including unmatched products"
            >
              <View style={s.flex}>
                <Text style={s.allName}>All collections</Text>
                <Text style={s.allMeta}>Everything, including unmatched products</Text>
              </View>
              {selected.length === 0 ? <Text style={s.tick}>✓</Text> : null}
            </Pressable>
          )}

          <View style={s.secLabel}>
            <Text style={s.secLabelText}>{drilled ? 'PICK ANY NUMBER OF SETS' : 'OR PICK A COLLECTION'}</Text>
            <Text style={s.secLabelCount}>{drilled ? visibleSets.length : collections.length}</Text>
          </View>

          {drilled ? (
            visibleSets.length === 0 ? (
              // The set list is finite and known, so a no-match is a typo or a wrong-series guess.
              // The useful response is to point back up a level, which is what this says.
              <View style={s.noMatch}>
                <Text style={s.noMatchTitle}>No set here by that name</Text>
                <Text style={s.noMatchBody}>
                  Search only looks inside {drilled.label}. Go back to try another series.
                </Text>
              </View>
            ) : (
              visibleSets.map((set) => {
                const on = draft.includes(set.id);
                return (
                  <Pressable
                    key={set.id}
                    style={s.row}
                    onPress={() => toggle(set.id)}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`${set.latinName ?? set.label}, ${setDate(set.releaseDate)}, ${set.count} ${set.count === 1 ? 'item' : 'items'}`}
                    // `aria-checked` rather than `accessibilityState`: react-native-web drops the
                    // latter on a Pressable, so on the web target the box rendered its tick with
                    // nothing behind it for a screen reader. This prop maps to the native state on
                    // iOS and Android and to the attribute on web, so one spelling serves all three.
                    aria-checked={on}
                  >
                    {/* An indicator, not the target — the whole row toggles. */}
                    <View style={[s.box, on && s.boxOn]}>
                      {on ? <Text style={s.boxTick}>✓</Text> : null}
                    </View>
                    <View style={s.flex}>
                      {/* Same rule as the feed header: Latin name leads, Japanese kept alongside. */}
                      <Text style={s.rowTitle}>
                        {set.latinName ?? set.label}
                        {set.latinName ? <Text style={s.rowTitleJa}>{`  ${set.label}`}</Text> : null}
                      </Text>
                      <Text style={s.rowMeta}>{setDate(set.releaseDate).toUpperCase()}</Text>
                    </View>
                    <Text style={s.count}>
                      {set.count} <Text style={s.countUnit}>{set.count === 1 ? 'item' : 'items'}</Text>
                    </Text>
                  </Pressable>
                );
              })
            )
          ) : (
            collections.map((row) => {
              const empty = row.count === 0;
              // A series is drilled, never selected — EXPERIENCE.md § Series row. Japanese before
              // its set names landed, and Unmatched, carry no level-2 rows at all, so for those the
              // level-1 row *is* the set row and toggles in place.
              const leaf = row.sets.length === 0;
              const on = leaf && draft.includes(row.id);
              return (
                <Pressable
                  key={row.id}
                  style={s.row}
                  disabled={empty}
                  onPress={() => (leaf ? toggle(row.id) : setDrilled(row))}
                  accessibilityRole={leaf ? 'checkbox' : 'button'}
                  accessibilityLabel={
                    empty
                      ? `${row.label}, nothing in stock`
                      : `${row.label}, ${row.count} items across ${row.sets.length} sets`
                  }
                  accessibilityState={{ disabled: empty }}
                  {...(leaf ? { 'aria-checked': on } : {})}
                >
                  {leaf && !empty ? (
                    <View style={[s.box, on && s.boxOn]}>{on ? <Text style={s.boxTick}>✓</Text> : null}</View>
                  ) : (
                    <View style={[s.symbol, empty && s.symbolEmpty]}>
                      <Text style={[s.symbolText, empty && s.dim]} numberOfLines={1}>
                        {row.id.slice(0, 5)}
                      </Text>
                    </View>
                  )}
                  <View style={s.flex}>
                    <Text style={[s.rowTitle, empty && s.dim]}>{row.label}</Text>
                    {empty ? null : <Text style={s.rowMeta}>{row.sets.length} SETS IN STOCK</Text>}
                  </View>
                  <Text style={[s.count, empty && s.dim]}>
                    {row.count} <Text style={s.countUnit}>{row.count === 1 ? 'item' : 'items'}</Text>
                  </Text>
                  {empty || leaf ? null : <Text style={s.chevron}>›</Text>}
                </Pressable>
              );
            })
          )}
        </ScrollView>

        {/*
          Over the list, never scrolled away: the user must always be able to escape the filter.
          Present at both levels, because a selection made at level 2 is committed from wherever the
          user happens to be when they decide they are done.
        */}
        <View style={s.actions}>
          <Pressable
            style={s.clear}
            disabled={draft.length === 0}
            onPress={() => setDraft([])}
            accessibilityRole="button"
            accessibilityLabel="Clear the selection"
          >
            <Text style={[s.clearText, draft.length === 0 && s.dim]}>Clear</Text>
          </Pressable>
          <Pressable
            style={s.applyBtn}
            onPress={() => apply(draft)}
            accessibilityRole="button"
            accessibilityLabel={
              draft.length === 0
                ? 'Apply, showing all collections'
                : `Apply ${draft.length} ${draft.length === 1 ? 'set' : 'sets'}`
            }
          >
            <Text style={s.applyText}>
              {draft.length === 0 ? 'Apply · All collections' : `Apply · ${draft.length} selected`}
            </Text>
          </Pressable>
        </View>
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
    /**
     * Fixed, not `maxHeight`. Sized to content, the sheet was tall at level 1 — 22 series rows
     * always overflow — and then snapped short on drilling into a series holding three sets, so the
     * back button and the row that had just been tapped both jumped to a new place. Level 2 replaces
     * level 1 *inside the same sheet*, and a container that resizes under a replacement reads as a
     * different sheet. 72% is the average of what the two levels want: level 1 scrolls exactly as it
     * did, and level 2 fits around nine sets before it needs to.
     */
    height: '72%',
  },
  grabber: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#DFE3EC', alignSelf: 'center', marginTop: space[2] },

  bar: {
    height: 56,
    paddingHorizontal: space[5],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F7',
  },
  barTitles: { flex: 1 },
  barBtn: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  barBtnText: { fontSize: 18, color: color.textHeading, fontWeight: '600' },
  sheetTitle: { ...type.sheetTitle, color: color.textHeading },
  sheetSub: { ...type.sheetSubtitle, color: color.textMuted, marginTop: 2 },

  tray: { paddingHorizontal: space[5], paddingTop: space[3], gap: 6, alignItems: 'center' },
  trayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: color.accentAction,
    borderRadius: rounded.full,
    paddingHorizontal: space[3],
    paddingVertical: 6,
  },
  trayChipText: { fontSize: 10.5, fontWeight: '700', color: color.accentActionInk },
  trayChipX: { fontSize: 9, fontWeight: '700', color: color.accentActionInk, opacity: 0.75 },

  searchWrap: { paddingHorizontal: space[5], paddingTop: space[3] },
  search: {
    minHeight: MIN_TAP,
    borderWidth: 1,
    borderColor: color.borderControl,
    borderRadius: rounded.md,
    paddingHorizontal: space[3],
    backgroundColor: color.priceContainer,
    ...type.rowTitle,
    color: color.textHeading,
  },

  list: { paddingHorizontal: space[5], paddingBottom: space[5] },
  flex: { flex: 1 },

  allRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: color.accentAction,
    borderRadius: rounded.xl,
    padding: 13,
    marginTop: space[4],
    minHeight: MIN_TAP,
  },
  allName: { ...type.rowTitle, color: color.accentActionInk },
  allMeta: { ...type.sheetSubtitle, color: '#9AA0AE', marginTop: 2 },
  tick: { color: color.accentActionInk, fontSize: 14, fontWeight: '700' },

  secLabel: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: space[5], paddingBottom: space[2] },
  secLabelText: { ...type.rowMeta, color: color.groupHeader },
  secLabelCount: { ...type.rowMeta, color: color.textMuted },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: 9,
    minHeight: MIN_TAP,
    borderBottomWidth: 1,
    borderBottomColor: color.dividerRow,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: rounded.sm,
    borderWidth: 1.5,
    borderColor: color.borderControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: color.accentAction, borderColor: color.accentAction },
  boxTick: { color: color.accentActionInk, fontSize: 12, fontWeight: '700' },
  symbol: {
    width: 30,
    height: 30,
    borderRadius: rounded.sm,
    backgroundColor: color.priceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbolEmpty: { backgroundColor: color.page },
  symbolText: { fontSize: 7.5, fontWeight: '700', color: color.textMuted },
  rowTitle: { ...type.rowTitle, color: color.textHeading },
  rowTitleJa: { fontSize: 9.5, fontWeight: '700', color: color.groupHeader, letterSpacing: 0 },
  rowMeta: { ...type.rowMeta, color: color.textMuted, marginTop: 2 },
  count: { ...type.rowTitle, color: color.textHeading },
  countUnit: { ...type.rowMeta, color: color.textMuted },
  chevron: { color: color.textMuted, fontSize: 16 },
  dim: { color: color.stockGone },

  noMatch: { paddingVertical: 32, alignItems: 'center', gap: space[2] },
  noMatchTitle: { ...type.rowTitle, color: color.textHeading },
  noMatchBody: { ...type.statusNote, color: color.textMuted, textAlign: 'center', lineHeight: 15 },

  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[5],
    paddingTop: space[3],
    borderTopWidth: 1,
    borderTopColor: '#F0F2F7',
  },
  clear: { minHeight: MIN_TAP, paddingHorizontal: space[2], justifyContent: 'center' },
  clearText: { ...type.rowTitle, color: color.textMuted },
  applyBtn: {
    flex: 1,
    minHeight: MIN_TAP,
    borderRadius: rounded.full,
    backgroundColor: color.accentAction,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: { ...type.buttonPrimary, color: color.accentActionInk },
});

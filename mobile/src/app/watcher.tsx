/**
 * The feed: one stream of product cards, sectioned by collection, newest release first.
 *
 * NEW and BACK IN STOCK are not fields on the feed — they are derived by joining `/api/events`
 * against each product key, because loudness is a property of what just changed, not of the
 * product. A product that restocked three days ago is simply in stock.
 */

import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fetchCollections, fetchEvents, fetchFeed } from '../api';
import type { CollectionRow, Feed, StoredEvent } from '../api';
import { CollectionsSheet } from '../components/CollectionsSheet';
import { MenuSheet } from '../components/MenuSheet';
import { ProductCard } from '../components/ProductCard';
import { latestByKey, loudState, offerKeys, setDate, since } from '../format';
import { color, rounded, space, type, MIN_TAP } from '../theme';

export default function FeedScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [feed, setFeed] = useState<Feed | null>(null);
  const [events, setEvents] = useState<StoredEvent[]>([]);
  const [collections, setCollections] = useState<CollectionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Applied set ids. Empty is "All collections" — the filter is additive, never a null sentinel. */
  const [sets, setSets] = useState<string[]>([]);
  const [inStockOnly, setInStockOnly] = useState(false);

  const load = useCallback(async () => {
    try {
      const [f, e, c] = await Promise.all([fetchFeed(), fetchEvents(), fetchCollections()]);
      setFeed(f);
      setEvents(e.events);
      setCollections(c.collections);
      setError(null);
    } catch (cause) {
      // The API lives on the dev machine, so "is the server running / am I on the same Wi-Fi" is
      // the likely answer, and the message says so rather than showing a bare stack.
      setError(cause instanceof Error ? cause.message : 'Could not reach the watcher');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const now = Date.now();
  const latest = latestByKey(events);

  const sections = (feed?.sections ?? [])
    .filter((section) => sets.length === 0 || sets.includes(section.id))
    .map((section) => ({
      ...section,
      items: inStockOnly ? section.items.filter((i) => i.stock === 'in-stock') : section.items,
    }))
    .filter((section) => section.items.length > 0);

  const products = (feed?.sections ?? []).reduce((n, section) => n + section.items.length, 0);

  /**
   * What the filter chip says. One set earns its name; more than one earns a count, because the
   * chip is a state indicator and a chip wide enough to list four set names stops being one.
   */
  const setLabel = (id: string): string => {
    for (const row of collections) {
      if (row.id === id && row.sets.length === 0) return row.label;
      const set = row.sets.find((x) => x.id === id);
      if (set) return set.latinName ?? set.label;
    }
    return id;
  };
  const filterLabel =
    sets.length === 0
      ? 'All collections'
      : sets.length === 1 && sets[0] !== undefined
        ? setLabel(sets[0])
        : `${sets.length} sets`;
  const filtered = sets.length > 0 || inStockOnly;

  return (
    <View style={s.root}>
      <View style={[s.appbar, { paddingTop: insets.top + 20 }]}>
        <View style={s.flex}>
          <Text style={s.h1}>Watching</Text>
          <Text style={s.sub}>
            {feed
              ? `${products} products · ${feed.sections.length} collections · ${since(feed.takenAt, now)} ago`
              : error
                ? 'Not connected'
                : 'Loading…'}
          </Text>
        </View>
        <Pressable
          style={s.menuBtn}
          onPress={() => setMenuOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Menu"
          hitSlop={(MIN_TAP - 38) / 2}
        >
          <View style={s.menuBar} />
          <View style={s.menuBar} />
          <View style={s.menuBar} />
        </Pressable>
        <Pressable
          style={s.profileBtn}
          onPress={() => router.push('/preferences')}
          accessibilityRole="button"
          accessibilityLabel="Preferences"
          hitSlop={(MIN_TAP - 38) / 2}
        >
          <View style={s.glyphHead} />
          <View style={s.glyphBody} />
        </Pressable>
      </View>

      <View style={s.chips}>
        <Pressable
          style={[s.chip, s.chipOn]}
          disabled={collections.length === 0}
          onPress={() => setSheetOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Filter collections, currently ${filterLabel}`}
        >
          <Text style={s.chipOnText}>{filterLabel}</Text>
        </Pressable>
        <Pressable
          style={[s.chip, inStockOnly ? s.chipOn : s.chipGhost]}
          onPress={() => setInStockOnly((v) => !v)}
          accessibilityRole="switch"
          // `aria-checked` rather than `accessibilityState`: react-native-web drops the latter on
          // a Pressable, so on web this announced as a switch with no state at all. Same spelling
          // works on iOS and Android, where RN maps the prop onto the native state.
          aria-checked={inStockOnly}
          accessibilityLabel="In stock only"
        >
          <Text style={inStockOnly ? s.chipOnText : s.chipGhostText}>In stock only</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[s.feed, { paddingBottom: insets.bottom + 28 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {!feed && !error ? <ActivityIndicator style={s.spinner} /> : null}

        {error ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>Can’t reach the watcher</Text>
            <Text style={s.emptyBody}>
              {error}. Check that the dev server is running and that this phone is on the same Wi-Fi.
            </Text>
          </View>
        ) : null}

        {/*
          Two different emptinesses, and conflating them was a lie in one direction or the other.
          Under a filter the data exists and the filter is hiding it, so the screen offers the two
          real ways out: widen, or accept and be told. With no filter at all there is nothing to
          widen to and the honest thing is to say when the watcher last ran.
        */}
        {feed && sections.length === 0 ? (
          filtered ? (
            <View style={s.empty}>
              <Text style={s.emptyTitle}>No products in these collections right now</Text>
              <Pressable
                style={s.emptyBtn}
                onPress={() => {
                  setSets([]);
                  setInStockOnly(false);
                }}
                accessibilityRole="button"
                accessibilityLabel="Widen to all collections"
              >
                <Text style={s.emptyBtnText}>Widen to All collections</Text>
              </Pressable>
              {/*
                Not a button: v1 has no watch list and the API is read-only, so a control here
                would promise a thing that does not exist. The sentence is true as written — the
                watcher crawls these sets on every pass whatever the feed is currently showing.
              */}
              <Text style={s.emptyBody}>
                Or leave it — we’re still watching {sets.length === 0 ? 'these products' : 'these sets'} and
                we’ll ping you the next time one lands.
              </Text>
            </View>
          ) : (
            <View style={s.empty}>
              <Text style={s.emptyTitle}>Nothing detected yet</Text>
              <Text style={s.emptyBody}>
                The watcher last ran {since(feed.takenAt, now)} ago and found no products to show.
              </Text>
            </View>
          )
        ) : null}

        {sections.map((section) => (
          <View key={section.id} style={s.section}>
            <View style={s.head}>
              <View style={s.headSymbol}>
                <Text style={s.headSymbolText}>SET</Text>
              </View>
              <View style={s.flex}>
                {/* Japanese sets lead with the Latin name and keep their own script alongside it,
                    smaller. Dropping the Japanese would make the section unmatchable against the
                    packaging a buyer is actually looking at; leading with it leaves a reader who
                    cannot read カタカナ with nothing to hold onto. */}
                <Text style={s.headName}>
                  {section.latinName ?? section.label}
                  {section.latinName ? <Text style={s.headNameJa}>{`  ${section.label}`}</Text> : null}
                </Text>
                <Text style={s.headMeta}>
                  {[section.seriesName, section.releaseDate ? setDate(section.releaseDate) : null]
                    .filter(Boolean)
                    .join(' · ')
                    .toUpperCase()}
                </Text>
                {/* The English release this set became — its own line, lower case, behind a `≈`.
                    It is a weaker claim than the name above it and has to read as one: the mapping
                    is many-to-one and lossy, so this orients someone who follows the English
                    releases and never identifies the box. The section is still Japanese. */}
                {section.englishName ? (
                  <Text style={s.headEn}>{`≈ ${section.englishName}`}</Text>
                ) : null}
              </View>
              <View style={s.headCount}>
                <Text style={s.headCountText}>
                  {section.items.filter((i) => i.stock === 'in-stock').length} in stock
                </Text>
              </View>
            </View>

            <View style={s.grid}>
              {section.items.map((item) => (
                <ProductCard
                  key={item.key}
                  item={item}
                  loud={loudState(offerKeys(item), latest, now)}
                  now={now}
                  onOpen={(key) => router.push(`/product/${encodeURIComponent(key)}`)}
                />
              ))}
              {/* Keeps a lone card in the last row at half width instead of stretching it. */}
              {section.items.length % 2 === 1 ? <View style={s.gridSpacer} /> : null}
            </View>
          </View>
        ))}
      </ScrollView>

      <CollectionsSheet
        visible={sheetOpen}
        collections={collections}
        selected={sets}
        onClose={() => setSheetOpen(false)}
        onApply={(ids) => {
          setSets(ids);
          setSheetOpen(false);
        }}
      />

      <MenuSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        onCentering={() => router.push('/centering')}
        onPortfolio={() => router.push('/portfolio')}
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.page },
  flex: { flex: 1 },

  appbar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: space[5],
    paddingBottom: space[4],
    gap: space[4],
  },
  h1: { ...type.screenTitle, color: color.textHeading },
  sub: { ...type.screenSubtitle, color: color.textMuted, marginTop: 3 },
  profileBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: color.accentAction,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: color.priceContainer,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  menuBar: { width: 16, height: 1.6, borderRadius: 1, backgroundColor: color.textHeading },
  // Drawn rather than an icon font: the shoulders-and-head mark from the mock, two views.
  glyphHead: { width: 7, height: 7, borderRadius: 3.5, borderWidth: 1.6, borderColor: color.accentActionInk },
  glyphBody: {
    width: 14,
    height: 7,
    borderWidth: 1.6,
    borderBottomWidth: 0,
    borderColor: color.accentActionInk,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    marginTop: 1.5,
  },

  chips: { flexDirection: 'row', gap: 6, paddingHorizontal: space[5], paddingBottom: space[3] },
  chip: {
    borderRadius: rounded.full,
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderWidth: 1,
    minHeight: 32,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: color.accentAction, borderColor: color.accentAction },
  chipOnText: { fontSize: 10.5, fontWeight: '700', color: color.accentActionInk },
  chipGhost: { backgroundColor: 'transparent', borderColor: color.borderControl, borderStyle: 'dashed' },
  chipGhostText: { fontSize: 10.5, fontWeight: '700', color: color.textMuted },

  feed: { paddingHorizontal: space[5] },
  spinner: { marginTop: 40 },
  section: { marginBottom: space[5] },

  head: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: space[3] },
  headSymbol: {
    width: 30,
    height: 30,
    borderRadius: rounded.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: color.borderSlot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headSymbolText: { fontSize: 7, fontWeight: '700', color: color.textMuted },
  headName: { ...type.collectionName, color: color.textHeading },
  // letterSpacing is reset: collectionName's -0.028em is tuned for Latin and crowds CJK glyphs.
  headNameJa: { fontSize: 10.5, fontWeight: '700', color: color.groupHeader, letterSpacing: 0 },
  headMeta: { ...type.collectionMeta, color: color.groupHeader, marginTop: 3 },
  // Not tracked-uppercase like headMeta: the `≈` line is a hedge, and shouting a hedge reads as a
  // claim. Same muted colour, so it sits below the name rather than competing with it.
  headEn: { fontSize: 10.5, fontWeight: '600', color: color.groupHeader, marginTop: 2 },
  headCount: {
    backgroundColor: color.priceContainer,
    borderRadius: rounded.full,
    paddingHorizontal: space[2],
    paddingVertical: 5,
  },
  headCountText: { fontSize: 9.5, fontWeight: '700', color: color.textBody },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[4] },
  // Matches ProductCard's basis so the lone card in an odd last row stays half width.
  gridSpacer: { flexGrow: 1, flexBasis: '40%' },

  empty: { paddingVertical: 48, alignItems: 'center', gap: space[3], paddingHorizontal: space[4] },
  emptyTitle: { ...type.collectionName, color: color.textHeading, textAlign: 'center' },
  emptyBody: { ...type.statusNote, color: color.textMuted, textAlign: 'center', lineHeight: 15 },
  emptyBtn: {
    minHeight: MIN_TAP,
    justifyContent: 'center',
    paddingHorizontal: space[5],
    borderRadius: rounded.full,
    backgroundColor: color.accentAction,
  },
  emptyBtnText: { ...type.buttonPrimary, color: color.accentActionInk },
});

/**
 * Product detail: the box, its stock state and freshness, and **every shop that has it, with the
 * price each is asking**.
 *
 * The retailer list is the point of this screen (operator decision 2026-10-06). The feed answers
 * "what can I buy"; this answers "where, and for how much", which is the first question a buyer
 * actually has and the one a per-listing feed could never put in front of them. Each row is its
 * own outbound tap, so the choice of shop is made by a human looking at prices side by side — the
 * app never picks one, and there is still no URL on the product itself to pick.
 *
 * Fetched by key from `/api/products/:key` rather than handed through navigation params, so the
 * screen shows the current snapshot even if the feed behind it is minutes old.
 *
 * The screen never asserts stock without saying when the watcher last looked — EXPERIENCE.md
 * § State Patterns makes that a rule of the surface, not a nicety, which is why `takenAt` rides
 * along in the same response as the stock field it qualifies.
 */

import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  clearWatch,
  fetchEvents,
  fetchProduct,
  fetchSets,
  fetchWatches,
  matchProduct,
  setWatch,
  type FeedItem,
  type FeedSection,
  type Offer,
  type SetOption,
  type StoredEvent,
  type WatchKind,
} from '../../api';
import { openBuyUrl } from '../../buy';
import { euro, goneStory, offerKeys, retailerName, since } from '../../format';
import { color, rounded, space, type, MIN_TAP } from '../../theme';

type ProductSection = Pick<FeedSection, 'id' | 'label' | 'latinName' | 'englishName'>;

export default function ProductScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [product, setProduct] = useState<FeedItem | null>(null);
  const [takenAt, setTakenAt] = useState<string | null>(null);
  const [events, setEvents] = useState<StoredEvent[]>([]);
  const [section, setSection] = useState<ProductSection | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** `undefined` while unknown, `null` once known to be unwatched. The button waits for the real answer. */
  const [watch, setWatchState] = useState<WatchKind | null | undefined>(undefined);

  useEffect(() => {
    if (!key) return;
    // Events are fetched alongside rather than folded into the product response, for the same
    // reason the feed joins them client-side: what just changed is a property of the event log,
    // not of the product, and the server stays a plain projection of the snapshot.
    Promise.all([fetchProduct(key), fetchEvents()])
      .then(([r, e]) => {
        setProduct(r.product);
        setTakenAt(r.takenAt);
        setSection(r.section);
        setEvents(e.events);
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not load product'));

    // Separate from the product load, and allowed to fail quietly. A server too old to know about
    // watches, or a dev build pointed at one, should still render the product — the control just
    // never leaves its loading state rather than taking the screen down with it.
    fetchWatches()
      .then(({ watches }) => setWatchState(watches.find((w) => w.key === key)?.kind ?? null))
      .catch(() => setWatchState(null));
  }, [key]);

  /**
   * Optimistic, and rolled back on failure.
   *
   * A watch is one cheap, reversible preference, and making the user look at a spinner to find out
   * whether a toggle took is a worse trade than briefly showing a state the server has not yet
   * confirmed. The rollback is what keeps that honest.
   */
  const toggle = useCallback(
    (kind: WatchKind) => {
      if (!key || watch === undefined) return;
      const before = watch;
      const next = watch === kind ? null : kind;
      setWatchState(next);
      const request = next === null ? clearWatch(key) : setWatch(key, next);
      request.catch(() => setWatchState(before));
    },
    [key, watch]
  );

  const now = Date.now();
  const gone = product !== null && product.stock !== 'in-stock';
  const story = product && gone ? goneStory(offerKeys(product), events, now) : null;

  return (
    <View style={s.root}>
      <View style={[s.bar, { paddingTop: insets.top + space[2] }]}>
        <Pressable
          // A notification deep-links straight here, so there is often no history behind this
          // screen — `back()` alone would leave the user stuck on the one screen the alert opened.
          // Falling through to the feed keeps the control honest in both arrivals.
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/watcher'))}
          style={s.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to feed"
        >
          <Text style={s.backGlyph}>‹</Text>
        </Pressable>
        {/* Same treatment as the feed's section header: Latin name leading, the set's own script
            kept alongside it smaller. The bar is the only place this screen names the collection,
            so dropping either half would leave one kind of reader unable to place the product. */}
        <Text style={s.barTitle} numberOfLines={1}>
          {section?.latinName ?? section?.label ?? ''}
          {section?.latinName ? <Text style={s.barTitleJa}>{`  ${section.label}`}</Text> : null}
        </Text>
      </View>

      <ScrollView contentContainerStyle={[s.body, { paddingBottom: insets.bottom + space[5] }]}>
        {!product && !error ? <ActivityIndicator style={s.spinner} /> : null}

        {error ? (
          <View style={s.empty}>
            <Text style={s.emptyTitle}>Can’t load this product</Text>
            <Text style={s.emptyBody}>{error}</Text>
          </View>
        ) : null}

        {product ? (
          <>
            <View style={[s.well, gone && s.wellGone]}>
              {product.imageUrl ? (
                <Image
                  source={{ uri: product.imageUrl }}
                  style={[s.image, gone && s.imageGone]}
                  contentFit="contain"
                  transition={140}
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <View style={s.fallback} />
              )}
            </View>

            {/*
              The stock claim and the freshness stamp are one accessibility element, because they
              are one sentence: read apart, "out of stock" is an assertion the screen is not
              entitled to make on its own.
            */}
            <View
              style={s.statusRow}
              accessibilityRole="text"
              accessibilityLabel={`${gone ? 'Out of stock' : 'In stock'}${
                takenAt ? `, checked ${since(takenAt, now)} ago` : ''
              }`}
            >
              {gone ? (
                <View style={s.gonePill}>
                  <Text style={s.gonePillText}>OUT OF STOCK</Text>
                </View>
              ) : (
                <>
                  <View style={s.dot} />
                  <Text style={s.statusText}>In stock</Text>
                </>
              )}
              {takenAt ? <Text style={s.freshness}>· checked {since(takenAt, now)} ago</Text> : null}
            </View>

            <Text style={s.title}>{product.title}</Text>

            {/*
              **These two cards used to promise an alert that now would not arrive.** They said
              "still watching this product" and "you get an alert the moment any shop lists it
              again", and both were true while dispatch broadcast to every registered handset.
              Watch-filtering (operator decision 2026-10-06) made them false by default: nobody is
              told about anything they did not ask for. The sentence that was a standing promise is
              now the label on a button, which is the honest version of the same offer.

              Sold out on arrival: the user tapped an alert and the stock went before they got here.
              EXPERIENCE.md is explicit that this must never read as an app error, because it is not
              one and it will happen often — so it is a plain explanation, not a banner, and it
              carries no apology.
            */}
            {story ? (
              <View style={s.gone}>
                <Text style={s.goneTitle}>Gone already.</Text>
                <Text style={s.goneBody}>
                  This one sold out about {since(story.spottedAt, Date.parse(story.soldOutAt))} after
                  we spotted it. That happens a lot — restocks move faster than anyone can.
                </Text>
              </View>
            ) : gone ? (
              // A product only stays in the feed for a short while after its last shop sells out
              // (see `RECENTLY_OUT_OF_STOCK_DAYS`), precisely so that the user can be offered this.
              <View style={s.gone}>
                <Text style={s.goneTitle}>Nobody has this right now.</Text>
                <Text style={s.goneBody}>
                  It stays here while the sell-out is recent. Ask to be told and we’ll ping you the
                  moment any shop lists it again.
                </Text>
              </View>
            ) : null}

            <WatchControls gone={gone} watch={watch} onToggle={toggle} />

            {/*
              Said once, under the control, and only to someone who has not used it. The default is
              silence and a reader has no way to know that — before the watch button every restock
              went to every handset, and nothing on screen would otherwise tell them that stopped.
            */}
            {watch === null ? (
              <Text style={s.note}>
                We only send alerts for products you’ve asked about. Nothing else will reach you.
              </Text>
            ) : null}

            <Text style={s.sectionLabel}>
              {product.offers.length === 1 ? 'WHERE TO BUY' : `WHERE TO BUY · ${product.offers.length} SHOPS`}
            </Text>

            {/*
              Already sorted by the server: buyable first, then cheapest. The order is the only
              recommendation this screen makes, and it is one the user can verify at a glance —
              unlike the "worth it / overpriced" tagging the operator wants next, which needs price
              history before it can be anything but an opinion.
            */}
            <View style={s.offers}>
              {product.offers.map((offer) => (
                <OfferRow key={`${offer.retailer}:${offer.sku}`} offer={offer} title={product.title} />
              ))}
            </View>

            {product.uncertain ? (
              // The flag half of "merge aggressively, flag the guess". It sits directly under the
              // prices because that is where a wrong merge shows up: two numbers that cannot belong
              // to the same box.
              <Text style={s.note}>
                These listings were matched by name, and “{product.formatLabel}” can mean more than
                one thing. Check the shop’s own title on each row before you buy.
              </Text>
            ) : null}

            {/*
              The module goes to whoever is looking at an unmatched product, because they are the
              only person who can see the box. 15 of the 26 live products sit in Unmatched waiting
              for an operator with a confirm queue; the person holding the blister already knows.

              Above the meta rows, not below them. Those rows are provenance and DESIGN.md puts
              provenance last on purpose; this is the one thing on an unmatched page we want acted
              on, and under four rows of reference data it reads as a footnote. The same order puts
              the "may be wrong" caveat ahead of the collection it is a caveat about.
            */}
            {product.setId === null ? (
              // Filing the product renames it, so the screen follows it to its new key rather than
              // sitting on one the server is about to stop answering. `replace`, not `push`: the
              // old key is gone and nobody should be able to go back to it.
              <MatchModule
                product={product}
                onMatched={(next) => router.replace(`/product/${encodeURIComponent(next)}`)}
              />
            ) : product.confident ? null : (
              // Honest about a guess rather than silently presenting it as fact.
              <Text style={s.note}>
                This product hasn’t been confidently matched to a set yet, so its collection may be
                wrong.
              </Text>
            )}

            <View style={s.metaRows}>
              {/* A Japanese set is named here the way the header names it, so the two agree. */}
              <Row
                label="Set"
                value={
                  section?.latinName
                    ? `${section.latinName}  ${section.label}`
                    : (product.setName ?? 'Not matched yet')
                }
              />
              {/* The `≈` is the whole point of this row and is never dropped: it says the English
                  set this one *became*, which is a different product on a different shelf. The
                  label says "roughly" in words as well, because a glyph alone is easy to skim past
                  and the mapping is lossy enough that skimming past it would mislead. */}
              {section?.englishName ? (
                <Row label="Roughly, in English" value={`≈ ${section.englishName}`} />
              ) : null}
              <Row label="Series" value={product.seriesName ?? '—'} />
              <Row label="Print run" value={product.printRun === 'JA' ? 'Japanese' : 'English'} />
              <Row label="Format" value={product.formatLabel ?? 'Not identified'} />
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

/**
 * The watch button, and — while nothing is buyable — the narrower offer beside it.
 *
 * **Why two controls and not a switch with options.** The two kinds are a containment, not a pair:
 * `updates` already includes every restock (`devicesWatching` in `src/watch/watchlist.ts` enforces
 * that in one place). So the second control is not "also tell me about stock", it is "tell me about
 * *only* stock" — a quieter subscription for someone who wants one sentence and no price traffic.
 * Offering it as an extra checkbox would read as additive and get both, which is the opposite of
 * what it is for. They are mutually exclusive here because the store holds one kind per install per
 * product, and that is deliberate: two rows in the table meaning "the loud one and the quiet one at
 * the same time" would be a state nobody asked for.
 *
 * **Why the quiet one only appears when the product is gone.** "Notify when it's available" is not
 * a sentence about something you can buy right now. While stock exists it would be an offer to be
 * told about a thing that has already happened.
 *
 * **Why it is disabled rather than hidden while `watch` is undefined.** The control's position is
 * part of the page; a button that appears a beat after the rest has a habit of arriving under a
 * finger already on its way down.
 */
function WatchControls({
  gone,
  watch,
  onToggle,
}: {
  gone: boolean;
  watch: WatchKind | null | undefined;
  onToggle: (kind: WatchKind) => void;
}) {
  const pending = watch === undefined;

  return (
    <View style={s.watchRow}>
      <WatchPill
        on={watch === 'updates'}
        pending={pending}
        label={watch === 'updates' ? 'Watching' : 'Watch'}
        // Spelled out for a screen reader, where the two-word label alone does not say what the
        // tap will do or what it signed you up for.
        hint={
          watch === 'updates'
            ? 'Watching. New shops and price changes will be sent. Double tap to stop.'
            : 'Watch. Get told when a new shop lists it or the price moves.'
        }
        onPress={() => onToggle('updates')}
      />
      {gone ? (
        <WatchPill
          on={watch === 'restock'}
          pending={pending}
          label={watch === 'restock' ? 'Will tell you' : 'Notify when available'}
          hint={
            watch === 'restock'
              ? 'You will be told when it is back in stock. Double tap to stop.'
              : 'Notify when available. One message, the first time any shop has it.'
          }
          onPress={() => onToggle('restock')}
        />
      ) : null}
    </View>
  );
}

/** The two controls are the same object in two states, so they are one component in two states. */
function WatchPill({
  on,
  pending,
  label,
  hint,
  onPress,
}: {
  on: boolean;
  pending: boolean;
  label: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={pending}
      style={[s.watchPill, on && s.watchPillOn, pending && s.watchPillPending]}
      accessibilityRole="button"
      // `checked` rather than `selected`: this is a subscription that is on or off, and a screen
      // reader saying "selected" would suggest one of a set had been picked.
      accessibilityState={{ checked: on, disabled: pending }}
      accessibilityLabel={hint}
    >
      <Text style={[s.watchPillText, on && s.watchPillTextOn]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * "Which set is this?", asked of the one person who can see the box.
 *
 * **Why ask the user at all.** 15 of the 26 live products are unmatched, most of them Japanese, and
 * they are unmatched because no retailer title names a set the reference data has. The confirm
 * queue has been waiting for an operator since it was built. Whoever opened this page is holding
 * the information, and asking them costs them one tap and nothing if they decline.
 *
 * **Why the answer applies to everyone** (operator decision 2026-10-06). A per-device answer would
 * leave the same product unmatched for the next 400 people and give us 400 copies of the same fact.
 * The write is per-listing and replaceable, so a wrong answer is corrected by the next one rather
 * than being permanent the way an operator alias is — see `src/matching/matches.ts`.
 *
 * **Why multiple sets.** Blisters and bundles hold packs from more than one set, and a picker that
 * accepts one answer would force the person who knows that to be wrong. The first pick is where the
 * product gets filed; the feed shows the card under every set chosen.
 *
 * The list is the whole set index for this print run, not a search box over nothing: 174 of the 186
 * Japanese sets have names that no Portuguese retailer title would ever contain, so a reader
 * scanning is more likely to recognise their set than to be able to spell it.
 */
function MatchModule({ product, onMatched }: { product: FeedItem; onMatched: (key: string) => void }) {
  const [options, setOptions] = useState<SetOption[] | null>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    fetchSets(product.printRun)
      .then(({ sets }) => setOptions(sets))
      // The module simply does not appear if the list cannot be fetched. There is nothing a user
      // can do about it and an error card on a product page would be noise about our problem.
      .catch(() => setOptions([]));
  }, [product.printRun]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = options ?? [];
    const hits = q
      ? all.filter(
          (o) =>
            o.name.toLowerCase().includes(q) ||
            o.id.toLowerCase().includes(q) ||
            (o.latinName?.toLowerCase().includes(q) ?? false)
        )
      : all;
    // Capped because this renders inside the page's own ScrollView — a second scrollable region
    // nested in the first is the classic way to make neither of them work.
    return hits.slice(0, 12);
  }, [options, query]);

  const toggle = (id: string) =>
    setPicked((before) => (before.includes(id) ? before.filter((x) => x !== id) : [...before, id]));

  const save = () => {
    if (picked.length === 0 || saving) return;
    setSaving(true);
    setFailed(null);
    matchProduct(product.key, picked)
      .then(({ key }) => onMatched(key))
      .catch((cause: unknown) => {
        setSaving(false);
        // The server's own words. Every refusal here names the set or the count it objected to.
        setFailed(cause instanceof Error ? cause.message : 'Could not save that');
      });
  };

  if (options !== null && options.length === 0) return null;

  return (
    <View style={s.match}>
      <Text style={s.matchTitle}>Do you know what’s in this?</Text>
      <Text style={s.matchBody}>
        We couldn’t work out which set this belongs to. If you can see the box, tell us — it files
        the product for everyone, and you can pick more than one if it holds packs from several.
      </Text>

      {picked.length > 0 ? (
        <View style={s.chips}>
          {picked.map((id) => {
            const option = options?.find((o) => o.id === id);
            return (
              <Pressable
                key={id}
                style={s.chip}
                onPress={() => toggle(id)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${option?.latinName ?? option?.name ?? id}`}
              >
                <Text style={s.chipText}>{option?.latinName ?? option?.name ?? id}</Text>
                <Text style={s.chipX}>✕</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <TextInput
        style={s.search}
        value={query}
        onChangeText={setQuery}
        placeholder="Search sets"
        placeholderTextColor={color.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Search sets"
      />

      <View style={s.options}>
        {matches.length === 0 ? (
          <Text style={s.matchBody}>No set matches “{query.trim()}”.</Text>
        ) : (
          matches.map((option) => {
            const on = picked.includes(option.id);
            return (
              <Pressable
                key={option.id}
                style={[s.option, on && s.optionOn]}
                onPress={() => toggle(option.id)}
                accessibilityRole="button"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${option.latinName ?? option.name}${option.seriesName ? `, ${option.seriesName}` : ''}`}
              >
                <View style={s.optionMain}>
                  {/* Same treatment as the section header: Latin name leading, the set's own
                      script kept alongside, so a reader who cannot read カタカナ can still pick. */}
                  <Text style={s.optionName} numberOfLines={1}>
                    {option.latinName ?? option.name}
                    {option.latinName ? <Text style={s.optionJa}>{`  ${option.name}`}</Text> : null}
                  </Text>
                  <Text style={s.optionMeta} numberOfLines={1}>
                    {option.seriesName ?? option.id}
                    {option.releaseDate ? ` · ${option.releaseDate.slice(0, 4)}` : ''}
                  </Text>
                </View>
                <Text style={on ? s.optionTickOn : s.optionTick}>{on ? '✓' : '+'}</Text>
              </Pressable>
            );
          })
        )}
      </View>

      {failed ? <Text style={s.matchError}>{failed}</Text> : null}

      <Pressable
        style={[s.matchSave, picked.length === 0 && s.matchSaveOff]}
        onPress={save}
        disabled={picked.length === 0 || saving}
        accessibilityRole="button"
        accessibilityState={{ disabled: picked.length === 0 || saving }}
        accessibilityLabel={
          picked.length === 0 ? 'Pick a set first' : `File this under ${picked.length} set${picked.length === 1 ? '' : 's'}`
        }
      >
        <Text style={s.matchSaveText}>
          {saving ? 'Saving…' : picked.length > 1 ? `File under ${picked.length} sets` : 'File this product'}
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * One shop's offer, and the only thing on this screen that leaves the app.
 *
 * The whole row is the link rather than a button inside it: the row *is* the choice, and a smaller
 * target inside a tappable-looking row is the kind of near-miss that costs a restock. Disabled when
 * that shop is out of stock — sending someone to a sold-out page wastes their time and the shop's
 * bandwidth — but the row is still shown, because "Toys R Us also stocks this, just not today" is
 * information worth having.
 *
 * The shop's own title is shown underneath when it differs from the product's name. On a merged
 * product that line is the evidence: if two rows describe different boxes, this is where it shows.
 */
function OfferRow({ offer, title }: { offer: Offer; title: string }) {
  const gone = offer.stock !== 'in-stock';
  const shop = retailerName(offer.retailer);
  const price = offer.priceEur === undefined ? 'Not listed' : euro(offer.priceEur);

  return (
    <Pressable
      style={s.offer}
      disabled={gone}
      onPress={() => void openBuyUrl(offer.buyUrl)}
      // A shop that does not have it is a row, not a link. Announcing "link" on something that
      // cannot be followed sends a screen reader user to a dead end the sighted layout never
      // offered them.
      accessibilityRole={gone ? 'text' : 'link'}
      accessibilityLabel={
        gone
          ? `${shop}, out of stock. ${price}.`
          : `Buy at ${shop} for ${price}. Opens the retailer's website.`
      }
    >
      <View style={s.offerMain}>
        <Text style={[s.offerShop, gone && s.offerShopGone]}>{shop}</Text>
        <Text style={[s.offerState, gone && s.offerStateGone]}>
          {gone ? (offer.stock === 'unknown' ? 'Stock unknown' : 'Out of stock') : 'In stock'}
        </Text>
        {offer.title === title ? null : (
          <Text style={s.offerTitle} numberOfLines={2}>
            {offer.title}
          </Text>
        )}
      </View>
      <View style={s.offerEnd}>
        <Text style={[s.offerPrice, gone && s.offerPriceGone]}>{price}</Text>
        {gone ? null : <Text style={s.offerGlyph}>↗</Text>}
      </View>
    </Pressable>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label.toUpperCase()}</Text>
      <Text style={s.rowValue}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.page },

  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[3], paddingBottom: space[2], gap: space[1] },
  backBtn: { width: MIN_TAP, height: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { fontSize: 26, color: color.textHeading, lineHeight: 30 },
  barTitle: { ...type.rowTitle, color: color.textMuted, flex: 1 },
  // letterSpacing reset for the same reason as the feed header's: rowTitle's negative tracking is
  // tuned for Latin and crowds CJK glyphs.
  barTitleJa: { fontSize: 10.5, fontWeight: '600', color: color.textMuted, letterSpacing: 0 },

  body: { paddingHorizontal: space[5], gap: space[4] },
  spinner: { marginTop: 40 },

  well: {
    height: 240,
    borderRadius: rounded.xl,
    backgroundColor: color.imageWell,
    borderWidth: 1,
    borderColor: color.borderChip,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  wellGone: { backgroundColor: color.imageWellDemoted, borderColor: color.borderTag },
  image: { width: '100%', height: '100%' },
  imageGone: { opacity: 0.45 },
  fallback: { width: 90, height: 120, borderRadius: rounded.md, borderWidth: 1.5, borderColor: color.borderSlot, opacity: 0.6 },

  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: color.stockAvailable },
  statusText: { ...type.statusNote, fontSize: 12, color: color.textBody },
  gonePill: { borderWidth: 1, borderColor: color.borderControl, borderRadius: rounded.full, paddingHorizontal: space[2], paddingVertical: 3 },
  gonePillText: { ...type.statePill, color: color.stockGone },
  freshness: { ...type.statusNote, fontSize: 12, color: color.textMuted },

  title: { fontSize: 19, fontWeight: '800', letterSpacing: -0.5, color: color.textHeading, lineHeight: 24 },

  // Drawn as an ordinary card, not an alert. Nothing here is a warning colour, because nothing
  // here went wrong.
  gone: {
    backgroundColor: color.card,
    borderRadius: rounded.lg,
    borderWidth: 1,
    borderColor: color.borderChip,
    padding: space[4],
    gap: space[2],
  },
  goneTitle: { ...type.collectionName, color: color.textHeading },
  goneBody: { ...type.statusNote, fontSize: 12, color: color.textBody, lineHeight: 17 },

  // Two pills share the row evenly rather than sizing to their text: "Watch" is three times
  // shorter than "Notify when available", and letting them size themselves would make the quiet
  // option the visually louder one.
  watchRow: { flexDirection: 'row', gap: space[2] },
  watchPill: {
    flex: 1,
    minHeight: MIN_TAP,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[4],
    borderRadius: rounded.full,
    borderWidth: 1,
    borderColor: color.borderControl,
    backgroundColor: color.card,
  },
  // Filled when on, outlined when off — the state is carried by the fill, not by the word alone,
  // so it survives being read at arm's length or by someone who does not parse "Watching" as
  // different from "Watch".
  watchPillOn: { backgroundColor: color.accentAction, borderColor: color.accentAction },
  watchPillPending: { opacity: 0.5 },
  watchPillText: { ...type.buttonPrimary, fontSize: 13, color: color.textHeading },
  watchPillTextOn: { color: color.accentActionInk },

  sectionLabel: { ...type.rowMeta, color: color.textMuted, marginBottom: -space[2] },
  offers: { backgroundColor: color.card, borderRadius: rounded.lg, borderWidth: 1, borderColor: color.borderChip, overflow: 'hidden' },
  offer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    minHeight: MIN_TAP + 10,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderBottomWidth: 1,
    borderBottomColor: color.dividerRow,
  },
  offerMain: { flex: 1, gap: 3 },
  offerShop: { ...type.rowTitle, color: color.textHeading },
  offerShopGone: { color: color.stockGone },
  offerState: { ...type.statusNote, fontSize: 11, color: color.stockAvailable },
  offerStateGone: { color: color.stockGone },
  offerTitle: { ...type.statusNote, fontSize: 11, color: color.textMuted, lineHeight: 15 },
  offerEnd: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  offerPrice: { ...type.price, color: color.textHeading },
  offerPriceGone: { color: color.stockGone, textDecorationLine: 'line-through' },
  offerGlyph: { color: color.accentAction, fontSize: 15, fontWeight: '600' },

  metaRows: { backgroundColor: color.card, borderRadius: rounded.lg, borderWidth: 1, borderColor: color.borderChip, paddingHorizontal: space[4] },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space[3], gap: space[4], borderBottomWidth: 1, borderBottomColor: color.dividerRow },
  rowLabel: { ...type.rowMeta, color: color.textMuted },
  rowValue: { ...type.rowTitle, color: color.textHeading, flexShrink: 1, textAlign: 'right' },

  note: { ...type.statusNote, color: color.textMuted, lineHeight: 14 },

  // An ordinary card, like the "gone" one. This is a request for help, not a warning that
  // something is broken, and nothing in the alert palette belongs anywhere near it.
  // Dashed, and borrowed deliberately: the Unmatched bucket's `headSymbol` draws the same 1px
  // dashed `borderSlot`, and it means the same thing in both places — this is a gap, not a state
  // the product should stay in. A solid border would have made the module look like another card
  // of facts, which is the one thing it is not.
  match: {
    backgroundColor: color.card,
    borderRadius: rounded.xl,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: color.borderSlot,
    padding: space[4],
    gap: space[3],
  },
  matchTitle: { ...type.collectionName, color: color.textHeading },
  matchBody: { ...type.statusNote, fontSize: 12, color: color.textBody, lineHeight: 17 },
  matchError: { ...type.statusNote, fontSize: 12, color: color.alertBadge, lineHeight: 17 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 32,
    paddingHorizontal: space[3],
    borderRadius: rounded.full,
    backgroundColor: color.accentAction,
  },
  chipText: { ...type.shopTag, fontSize: 11, color: color.accentActionInk },
  chipX: { fontSize: 10, color: color.accentActionInk, opacity: 0.8 },

  search: {
    minHeight: MIN_TAP,
    paddingHorizontal: space[4],
    borderRadius: rounded.md,
    borderWidth: 1,
    borderColor: color.borderControl,
    backgroundColor: color.page,
    color: color.textHeading,
    fontSize: 14,
  },

  options: { borderRadius: rounded.md, borderWidth: 1, borderColor: color.borderChip, overflow: 'hidden' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: MIN_TAP,
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderBottomWidth: 1,
    borderBottomColor: color.dividerRow,
  },
  optionOn: { backgroundColor: color.priceContainer },
  optionMain: { flex: 1, gap: 2 },
  optionName: { ...type.rowTitle, color: color.textHeading },
  // As `barTitleJa`: rowTitle's negative tracking is tuned for Latin and crowds CJK glyphs.
  optionJa: { fontSize: 11, fontWeight: '600', color: color.textMuted, letterSpacing: 0 },
  optionMeta: { ...type.statusNote, fontSize: 10.5, color: color.textMuted },
  optionTick: { fontSize: 16, color: color.textMuted },
  optionTickOn: { fontSize: 15, color: color.accentAction, fontWeight: '800' },

  matchSave: {
    minHeight: MIN_TAP,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: rounded.full,
    backgroundColor: color.accentAction,
  },
  // Dimmed rather than hidden: the button is what tells the user that picking leads somewhere.
  matchSaveOff: { opacity: 0.35 },
  matchSaveText: { ...type.buttonPrimary, fontSize: 13, color: color.accentActionInk },

  empty: { paddingVertical: 48, alignItems: 'center', gap: space[2] },
  emptyTitle: { ...type.collectionName, color: color.textHeading },
  emptyBody: { ...type.statusNote, color: color.textMuted, textAlign: 'center' },
});

import type { Collection, JapaneseSetNames, PrintRun } from '../domain/types.ts';
import { formatOf } from '../matching/format.ts';
import type { Resolver } from '../matching/resolve.ts';
import { resolve } from '../matching/resolve.ts';
import type { ProductState, Snapshot, Stock } from '../watch/changes.ts';
import { collectionFor, sectionLabel } from './collection.ts';

/**
 * Turns a snapshot into the feed the app renders.
 *
 * EXPERIENCE.md, Information Architecture: **one infinite stream, grouped by set, newest release
 * first**, with the Unmatched bucket at the tail.
 *
 * **The stream is products, not listings** (operator decision 2026-10-06). A snapshot holds one
 * entry per retailer listing; the feed folds the listings that are the same physical box into one
 * card carrying every shop that has it. The retailer stops being a tag on a card and becomes a row
 * on the detail page, which is the only shape in which "who has this, and for how much" is a
 * question the app can answer.
 *
 * **Only what is on the shelf is shown.** A set with nothing available does not appear, in the
 * stream or in the filters. The exception is the recently sold out, kept visible because the whole
 * point of the product is to tell you when one of those comes back; see `RECENTLY_OUT_OF_STOCK_DAYS`.
 */

/** One retailer's listing of a product. The unit the watcher actually crawls. */
export type Offer = {
  retailer: string;
  sku: string;
  /** The retailer's own title, verbatim. The product's `title` may be canonicalised; this is not. */
  title: string;
  /**
   * The retailer's own product page, and the only URL this API hands the app.
   *
   * The server never follows it on the user's behalf and there is no redirect endpoint anywhere in
   * this API — not because of any commission arrangement (there is none; see the brief addendum
   * § SealedWatch), but because a service that sits in the middle of the tap learns what each user
   * bought, and this one has no reason to know that.
   */
  buyUrl: string;
  stock: Stock;
  priceEur?: number;
  imageUrl?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  outOfStockSince?: string;
};

export type FeedItem = {
  /** `${printRun}:${setId}:${formatId}` when both axes are known, else `${retailer}:${sku}`. */
  key: string;
  /** Canonical where both axes are known, else the plainest retailer title. */
  title: string;
  /** In stock if any offer is; out of stock only when one positively says so; else unknown. */
  stock: Stock;
  /** The cheapest in-stock offer, or the cheapest known price when nothing is buyable. */
  priceEur?: number;
  imageUrl?: string;
  /** `null` when no title in the group named a packaging format. Such a product never merges. */
  formatId: string | null;
  formatLabel: string | null;
  /**
   * This card merges listings on a format word that could mean more than one thing.
   *
   * The operator chose to merge aggressively and flag the guess (2026-10-06). This is the flag, and
   * the app renders it on the retailer list — the place where a wrong merge is visible as two prices
   * that do not belong to the same box.
   */
  uncertain: boolean;
  offers: Offer[];
  printRun: PrintRun;
  setId: string | null;
  setName: string | null;
  seriesId: string | null;
  seriesName: string | null;
  /** False when the set match needs operator confirmation. The card still renders; the grouping differs. */
  confident: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  /** When the *last* retailer holding it sold out. Absent while anything is buyable. */
  outOfStockSince?: string;
};

export type FeedSection = {
  /** `setId` for a set, or the literal `japanese` / `unmatched`. */
  id: string;
  label: string;
  /**
   * The Latin-script name of a Japanese set, when one is known.
   *
   * Set for JA sections only; null everywhere else, because an English section's `label` is already
   * Latin and repeating it would render the name twice. The app leads with this and keeps `label`
   * alongside at a smaller size — a reader who cannot read カタカナ gets a name they can hold onto,
   * and a reader who can still sees the set as the retailer and the packaging write it.
   */
  latinName: string | null;
  /**
   * The English set this Japanese set fed into, when there is one. **An approximation, and the UI
   * owes it a `≈`.**
   *
   * A weaker claim than `latinName` and it must read as one. `latinName` transliterates this set's
   * own name; this names a *different* set. The relationship is many-to-one and lossy — Mega Brave
   * and Mega Symphonia both became Mega Evolution, Japanese sets get split and reprinted across
   * several English ones — so it orients a reader who knows the English releases and it does not
   * identify the product. Null when there is no counterpart, and the line is simply not drawn.
   *
   * It changes nothing about where the product is filed: a Japanese set keeps its own collection
   * (operator decision 2026-10-06). See `src/reference/ja-romanised.json`.
   */
  englishName: string | null;
  kind: Collection['kind'];
  /**
   * The print run every item in this section shares.
   *
   * A section always has exactly one: a set section draws its id from a single print run's index,
   * `japanese` is JA by definition, and a JA product never falls to Unmatched (see `collection.ts`),
   * so `unmatched` is EN. `buildCollections` needs this to file a Japanese set under the Japanese
   * collection rather than under a same-named English series.
   */
  printRun: PrintRun;
  seriesId: string | null;
  seriesName: string | null;
  releaseDate: string | null;
  items: FeedItem[];
};

export type Feed = {
  takenAt: string;
  sections: FeedSection[];
};

/**
 * How long a sold-out product stays in the feed.
 *
 * The operator's rule is "show the recently out of stock" (2026-10-06); this is the number that
 * makes "recently" a thing the code can decide. Two weeks is an assumption, not a measurement — it
 * is long enough that a Friday sell-out is still there the Friday after next, and short enough that
 * a set which has genuinely finished its run leaves rather than accumulating. Revisit once there is
 * data on how long a continente drought actually lasts.
 */
export const RECENTLY_OUT_OF_STOCK_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

const sectionId = (collection: Collection): string =>
  collection.kind === 'set' ? collection.setId : collection.kind === 'japanese-unsorted' ? 'japanese' : 'unmatched';

/**
 * Sort rank for the section list. Lower sorts first.
 *
 * Sets lead, newest release first. Japanese follows: it is a real collection and a peer of the
 * series, but it has no release date to interleave on until romanised set names land (Q15).
 * Unmatched is last, because the spine puts it "at the tail" and because a growing Unmatched is a
 * failure the operator should have to scroll past, not the first thing a user sees.
 */
function rank(section: FeedSection): [number, string] {
  if (section.kind === 'unmatched') return [3, ''];
  if (section.kind === 'japanese-unsorted') return [2, ''];
  // Undated sets sort after dated ones rather than being given an invented date.
  if (!section.releaseDate) return [1, ''];
  return [0, section.releaseDate];
}

function compare(a: FeedSection, b: FeedSection): number {
  const [ra, da] = rank(a);
  const [rb, db] = rank(b);
  if (ra !== rb) return ra - rb;
  if (da !== db) return da < db ? 1 : -1; // newest release first
  return a.label.localeCompare(b.label);
}

/**
 * A delisted listing is not in the feed.
 *
 * It did not sell out — it left the catalogue (EXPERIENCE.md Q16). Drawing it as an out-of-stock
 * row would invite the user to watch for a restock that is never coming. A product all of whose
 * offers are delisted has no offers left and so never becomes a card at all.
 */
const crawlable = (p: ProductState): boolean => p.stock !== 'delisted';

/** In stock first, then cheapest, then by name so the order is stable across crawls. */
function compareOffers(a: Offer, b: Offer): number {
  const buyable = Number(b.stock === 'in-stock') - Number(a.stock === 'in-stock');
  if (buyable !== 0) return buyable;
  if (a.priceEur !== b.priceEur) {
    if (a.priceEur === undefined) return 1;
    if (b.priceEur === undefined) return -1;
    return a.priceEur - b.priceEur;
  }
  return a.retailer.localeCompare(b.retailer);
}

/**
 * The best price to put on the card.
 *
 * In-stock offers only when there are any: a cheaper price at a shop that cannot sell it to you is
 * not the price, and showing it would make the card read as a better deal than it is.
 */
function bestPrice(offers: readonly Offer[]): number | undefined {
  const buyable = offers.filter((o) => o.stock === 'in-stock');
  const priced = (buyable.length > 0 ? buyable : offers).map((o) => o.priceEur).filter((p) => p !== undefined);
  return priced.length > 0 ? Math.min(...priced) : undefined;
}

/**
 * `in-stock` the moment any shop has it; `out-of-stock` only when a shop positively said so.
 *
 * A product whose every listing failed to publish availability is `unknown`, which the visibility
 * rule treats as still on the shelf — a page we could not read is not evidence of a sell-out.
 */
function derivedStock(offers: readonly Offer[]): Stock {
  if (offers.some((o) => o.stock === 'in-stock')) return 'in-stock';
  if (offers.some((o) => o.stock === 'out-of-stock')) return 'out-of-stock';
  return 'unknown';
}

const max = (values: readonly string[]): string | undefined =>
  values.length === 0 ? undefined : values.reduce((a, b) => (a > b ? a : b));

/**
 * The plainest of the retailer titles, used when the product cannot be named canonically.
 *
 * Shortest wins: retailers prefix and suffix the same box with store furniture, and the shortest
 * title is the one carrying the least of it.
 */
const plainestTitle = (offers: readonly Offer[]): string =>
  offers.map((o) => o.title).reduce((a, b) => (b.length < a.length ? b : a));

/**
 * `names` is the Japanese set's English table entry, when it has one.
 *
 * It is used for exactly one thing — the product's display `title`. `setName` stays the set's real
 * name from the index, because the metadata rows, the queue and every comparison downstream mean
 * *the set as TCGdex has it* and would quietly start meaning something else if this overwrote it.
 */
function buildItem(
  key: string,
  offers: Offer[],
  match: ReturnType<typeof resolve>,
  names: JapaneseSetNames | null
): FeedItem {
  offers.sort(compareOffers);
  const format = formatOf(plainestTitle(offers));
  const stock = derivedStock(offers);
  const price = bestPrice(offers);
  const image = (offers.find((o) => o.imageUrl !== undefined) ?? offers[0])?.imageUrl;

  return {
    key,
    // Latin-script name first when there is one, so a card, a detail screen and a push notification
    // all name a Japanese box in a script the reader can hold onto. The set's own name is not lost:
    // the section header above the card and the Set row on the detail screen both still carry it.
    title: match.setName && format ? `${names?.latin ?? match.setName} ${format.label}` : plainestTitle(offers),
    stock,
    ...(price === undefined ? {} : { priceEur: price }),
    ...(image === undefined ? {} : { imageUrl: image }),
    formatId: format?.id ?? null,
    formatLabel: format?.label ?? null,
    uncertain: offers.length > 1 && format?.confident === false,
    offers,
    printRun: match.printRun,
    setId: match.setId,
    setName: match.setName,
    seriesId: match.seriesId,
    seriesName: match.seriesName,
    confident: match.confident,
    firstSeenAt: offers.map((o) => o.firstSeenAt).reduce((a, b) => (a < b ? a : b)),
    lastSeenAt: max(offers.map((o) => o.lastSeenAt)) as string,
    // When the *last* shop holding it sold out, not the first. Only meaningful while nothing is
    // buyable, so it is dropped outright otherwise rather than left to go stale on the card.
    ...(stock === 'in-stock' ? {} : withOutOfStockSince(offers)),
  };
}

const withOutOfStockSince = (offers: readonly Offer[]): { outOfStockSince?: string } => {
  const since = max(offers.map((o) => o.outOfStockSince).filter((s) => s !== undefined));
  return since === undefined ? {} : { outOfStockSince: since };
};

/**
 * Whether a product still belongs on the shelf.
 *
 * Available products always. Sold-out products only while the sell-out is recent, because a user
 * who missed a drop by a day wants to be told when it comes back, and a user looking at a set that
 * finished its run two months ago is reading a museum. `unknown` counts as present: it is the
 * answer for a page that published no availability, which is a hole in our reading rather than a
 * claim about the shelf, and ageing a product out on the strength of it would be a lie by omission.
 */
function visible(item: FeedItem, now: number): boolean {
  if (item.stock !== 'out-of-stock') return true;
  const since = Date.parse(item.outOfStockSince ?? item.firstSeenAt);
  return Number.isNaN(since) || now - since <= RECENTLY_OUT_OF_STOCK_DAYS * DAY_MS;
}

/**
 * Which product a listing belongs to — the key a card, a detail route and a watch all use.
 *
 * Both axes or nothing. A listing missing either one keeps its `retailer:sku` and stays its own
 * product, which is the conservative half of "merge aggressively, flag the guess": the guess being
 * flagged is *which* format, never *whether* there is one.
 *
 * Exported because `src/notify/dispatch.ts` has to answer the same question from the other side —
 * a change event is keyed by listing, a watch is keyed by product, and the two have to agree
 * exactly or a watcher is told about a box they are not watching. One definition, no second
 * opinion.
 */
export function productKeyOf(
  listing: { retailer: string; sku: string; url: string; title: string },
  resolver: Resolver
): string {
  const match = resolve(listing, resolver);
  const format = formatOf(listing.title);
  return match.setId && format
    ? `${match.printRun}:${match.setId}:${format.id}`
    : `${listing.retailer}:${listing.sku}`;
}

/**
 * Every collection a product belongs to, primary first.
 *
 * Almost always a single entry — `collectionFor` is still the whole rule for where a product is
 * filed, and the extras exist only because a user match may name several sets (`alsoSetIds`). An
 * extra that does not resolve to a real set with a real series is dropped rather than drawn as a
 * nameless section: the user picked from a list of sets, so a gap here means the reference data
 * moved under us, and inventing a label for it would be worse than losing the row.
 */
function collectionsFor(match: ReturnType<typeof resolve>, resolver: Resolver): Collection[] {
  const primary = collectionFor(match);
  if (primary.kind !== 'set' || !match.alsoSetIds) return [primary];

  const index = resolver.indexes[match.printRun];
  const extras: Collection[] = [];
  for (const setId of match.alsoSetIds) {
    if (setId === primary.setId) continue;
    const set = index.setById(setId);
    const series = set ? index.seriesFor(set) : undefined;
    if (!set || !series) continue;
    extras.push({ kind: 'set', seriesId: series.id, seriesName: series.name, setId: set.id, setName: set.name });
  }
  return [primary, ...extras];
}

/**
 * `romanised` maps TCGdex JA set id to what we can say about it in English
 * (`src/reference/load.ts`). It is a parameter rather than something read in here so this module
 * stays pure, and it is deliberately not part of `Resolver`: matching must not be able to reach it.
 *
 * `now` decides what counts as recently sold out, and defaults to the moment the snapshot was
 * taken — the feed describes the shelf as the crawl found it, not as it is at render time.
 */
export function buildFeed(
  snapshot: Snapshot,
  resolver: Resolver,
  romanised: ReadonlyMap<string, JapaneseSetNames> = new Map(),
  now: string = snapshot.takenAt
): Feed {
  type Group = { match: ReturnType<typeof resolve>; offers: Offer[] };
  const groups = new Map<string, Group>();

  for (const state of Object.values(snapshot.products)) {
    if (!crawlable(state)) continue;

    const match = resolve(
      { retailer: state.retailer, sku: state.sku, url: state.url, title: state.title },
      resolver
    );
    const key = productKeyOf(state, resolver);

    const offer: Offer = {
      retailer: state.retailer,
      sku: state.sku,
      title: state.title,
      buyUrl: state.url,
      stock: state.stock,
      ...(state.priceEur === undefined ? {} : { priceEur: state.priceEur }),
      ...(state.imageUrl === undefined ? {} : { imageUrl: state.imageUrl }),
      firstSeenAt: state.firstSeenAt,
      lastSeenAt: state.lastSeenAt,
      ...(state.outOfStockSince === undefined ? {} : { outOfStockSince: state.outOfStockSince }),
    };

    const group = groups.get(key);
    if (group) group.offers.push(offer);
    else groups.set(key, { match, offers: [offer] });
  }

  const at = Date.parse(now);
  const sections = new Map<string, FeedSection>();

  for (const [key, group] of groups) {
    const { match } = group;
    // Only Japanese sets consult the table. An English set's own name is already the English name,
    // so every field here would render it a second time.
    const names = (match.printRun === 'JA' && match.setId && romanised.get(match.setId)) || null;

    const item = buildItem(key, group.offers, match, names);
    if (!visible(item, at)) continue;

    // Normally one. More when somebody matched a blister to the several sets whose packs are
    // actually inside it — the same card is then shown under each, because a buyer looking for
    // Mega Evolution packs wants to find the bundle that contains them, and a card filed only
    // under the first set is invisible to exactly the person it is for.
    for (const collection of collectionsFor(match, resolver)) {
      const id = sectionId(collection);

      let section = sections.get(id);
      if (!section) {
        const setId = collection.kind === 'set' ? collection.setId : null;
        const set = setId ? resolver.indexes[match.printRun].setById(setId) : undefined;
        // A secondary section is a *different* set, so it must not inherit the primary set's
        // Japanese names — that is what `setId` is read back for rather than reusing `names`.
        const sectionNames = (match.printRun === 'JA' && setId && romanised.get(setId)) || null;
        section = {
          id,
          label: sectionLabel(collection),
          latinName: sectionNames?.latin ?? null,
          englishName: sectionNames?.englishName ?? null,
          kind: collection.kind,
          printRun: match.printRun,
          seriesId: collection.kind === 'set' ? collection.seriesId : null,
          seriesName: collection.kind === 'set' ? collection.seriesName : null,
          releaseDate: (collection.kind === 'set' && set?.releaseDate) || null,
          items: [],
        };
        sections.set(id, section);
      }
      section.items.push(item);
    }
  }

  for (const section of sections.values()) {
    // In stock first — the whole product exists to surface what is buyable right now — then the
    // most recently seen, so a card that just changed sits above one that has been static for days.
    section.items.sort((a, b) => {
      const buyable = Number(b.stock === 'in-stock') - Number(a.stock === 'in-stock');
      return buyable !== 0 ? buyable : b.lastSeenAt.localeCompare(a.lastSeenAt);
    });
  }

  return { takenAt: snapshot.takenAt, sections: [...sections.values()].sort(compare) };
}

/**
 * Level-1 filter rows: the series that currently hold something, plus Japanese and Unmatched.
 *
 * **Reversed 2026-10-06.** This listed all 21 English series whether or not they held stock, on the
 * reading that the filter is a map of the hobby rather than a summary of today's shelf
 * (EXPERIENCE.md Q17). The operator overruled it: a set with nothing available gets no visibility
 * anywhere, filters included. An empty row is a dead end dressed as a destination — it costs a tap
 * to learn nothing — and the map-of-the-hobby argument was always about browsing, which is not what
 * this product is for.
 *
 * Counts are products, not listings: two shops holding the same box is one thing to buy.
 */
export type CollectionRow = {
  id: string;
  label: string;
  kind: 'series' | 'japanese-unsorted' | 'unmatched';
  count: number;
  /** Level-2 rows. Only sets that currently hold product, since level 2 is a drill-down. */
  sets: Array<{
    id: string;
    label: string;
    /** As `FeedSection.latinName`: set for Japanese sets, null otherwise. */
    latinName: string | null;
    count: number;
    releaseDate: string | null;
  }>;
};

const JAPANESE = 'japanese';

export function buildCollections(feed: Feed, resolver: Resolver): CollectionRow[] {
  const rows = new Map<string, CollectionRow>();

  // The Japanese row is a view over products whose print run is JA (EXPERIENCE.md rule 1), so it is
  // present whenever the feed holds any — whether or not their sets are named yet. Before the first
  // aliases were written this row arrived for free as the `japanese-unsorted` section; the moment
  // those products matched real sets, that section disappeared and took the row with it, dropping
  // 12 of 26 live products out of level 1 entirely. Seeding it here is what makes rule 1's promise
  // — "when JP set names arrive, nothing moves" — actually hold.
  if (feed.sections.some((s) => s.printRun === 'JA')) {
    rows.set(JAPANESE, { id: JAPANESE, label: 'Japanese', kind: 'japanese-unsorted', count: 0, sets: [] });
  }

  for (const section of feed.sections) {
    if (section.kind === 'unmatched') {
      rows.set(section.id, { id: section.id, label: section.label, kind: 'unmatched', count: section.items.length, sets: [] });
      continue;
    }

    // A Japanese set is a level-2 row *under Japanese*, never under the English series of the same
    // id — the two print runs share ids for four sets and mean different things by all of them.
    // EXPERIENCE.md rule 2: level 2 held one "All Japanese" row until the set names landed and holds
    // the real sets after, with no change to the interaction.
    const rowId = section.printRun === 'JA' ? JAPANESE : section.seriesId;
    if (!rowId) continue;
    let row = rows.get(rowId);
    if (!row) {
      // A series earns a row by holding something. `everySeries()` is still the source of the name,
      // so a series the feed reaches stays named even if its sections are all Unmatched-adjacent.
      const series = resolver.indexes.EN.everySeries().find((s) => s.id === rowId);
      row = { id: rowId, label: series?.name ?? section.seriesName ?? rowId, kind: 'series', count: 0, sets: [] };
      rows.set(rowId, row);
    }
    row.count += section.items.length;
    if (section.kind === 'set') {
      row.sets.push({
        id: section.id,
        label: section.label,
        latinName: section.latinName,
        count: section.items.length,
        releaseDate: section.releaseDate,
      });
    }
  }

  const order = (r: CollectionRow): number => (r.kind === 'unmatched' ? 2 : r.kind === 'japanese-unsorted' ? 1 : 0);

  return [...rows.values()].sort((a, b) => order(a) - order(b) || b.count - a.count || a.label.localeCompare(b.label));
}

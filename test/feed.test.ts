import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildCollections, buildFeed, RECENTLY_OUT_OF_STOCK_DAYS } from '../src/feed/feed.ts';
import type { FeedItem } from '../src/feed/feed.ts';
import { AliasTable } from '../src/matching/aliases.ts';
import { loadResolver } from '../src/reference/load.ts';
import type { ProductState, Snapshot, Stock } from '../src/watch/changes.ts';

// Neither store is left to its default: both read live files that the operator and the app can
// change, and the assertions below are about grouping, not about today's `data/`.
const resolver = loadResolver(new AliasTable(), { get: () => undefined });
const AT = '2026-09-30T09:00:00.000Z';

type Listing = {
  retailer: string;
  title: string;
  stock?: Stock;
  priceEur?: number;
  imageUrl?: string;
  outOfStockSince?: string;
  lastSeenAt?: string;
};

let sku = 0;
function snapshotOf(listings: readonly Listing[], takenAt = AT): Snapshot {
  const products: Record<string, ProductState> = {};
  for (const l of listings) {
    const state: ProductState = {
      retailer: l.retailer,
      sku: `s${++sku}`,
      url: `https://${l.retailer}.test/p/${sku}`,
      title: l.title,
      stock: l.stock ?? 'in-stock',
      ...(l.priceEur === undefined ? {} : { priceEur: l.priceEur }),
      ...(l.imageUrl === undefined ? {} : { imageUrl: l.imageUrl }),
      firstSeenAt: AT,
      lastSeenAt: l.lastSeenAt ?? takenAt,
      ...(l.outOfStockSince === undefined ? {} : { outOfStockSince: l.outOfStockSince }),
    };
    products[`${state.retailer}:${state.sku}`] = state;
  }
  return { takenAt, products };
}

const items = (listings: readonly Listing[], takenAt = AT, now = takenAt): FeedItem[] =>
  buildFeed(snapshotOf(listings, takenAt), resolver, new Map(), now).sections.flatMap((s) => s.items);

const only = (listings: readonly Listing[], now?: string): FeedItem => {
  const all = items(listings, AT, now);
  assert.equal(all.length, 1, `expected one product, got ${all.map((i) => i.title).join(' | ')}`);
  return all[0] as FeedItem;
};

/** The same physical box, as three shops would write it. */
const ETB = 'Pitch Black Elite Trainer Box';

describe('folding retailer listings into one product', () => {
  it('merges two shops selling the same box into one card carrying both', () => {
    const product = only([
      { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}`, priceEur: 54.99 },
      { retailer: 'toysrus', title: `Pokemon TCG Pitch Black ETB`, priceEur: 49.99 },
    ]);
    assert.equal(product.offers.length, 2);
    assert.deepEqual(product.offers.map((o) => o.retailer), ['toysrus', 'continente'], 'cheapest first');
  });

  it('keeps two different formats of the same set apart', () => {
    // The failure this guards is the expensive one: an Elite Trainer Box and a single booster
    // merged into one card would put a 5 euro price on a 55 euro product.
    const all = items([
      { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}` },
      { retailer: 'continente', title: 'Pokémon - Cartas TCG Pitch Black Booster' },
    ]);
    assert.equal(all.length, 2);
  });

  it('keeps the same format of two different sets apart', () => {
    const all = items([
      { retailer: 'continente', title: 'Pokémon - Cartas TCG - Pitch Black Elite Trainer Box' },
      { retailer: 'continente', title: 'Pokémon - Cartas TCG - Chaos Rising Elite Trainer Box' },
    ]);
    assert.equal(all.length, 2);
  });

  it('refuses to merge a listing that names no format, however alike the titles look', () => {
    // "Merge aggressively, flag the guess" (operator, 2026-10-06) is a decision about *which*
    // format, never about *whether* there is one. With no format word there is no second axis, so
    // there is nothing to be confident or unconfident about and the listing stays on its own.
    const all = items([
      { retailer: 'continente', title: 'Pokémon - Cartas TCG Battle Partners - Versão Japonesa' },
      { retailer: 'toysrus', title: 'Pokemon Battle Partners' },
    ]);
    assert.equal(all.length, 2);
    for (const item of all) assert.equal(item.formatId, null);
  });

  it('refuses to merge a listing whose set it could not place', () => {
    const all = items([
      { retailer: 'continente', title: 'Pokémon - Cartas TCG Mystery Thing Booster' },
      { retailer: 'toysrus', title: 'Pokemon Other Thing Booster' },
    ]);
    assert.equal(all.length, 2);
    for (const item of all) assert.equal(item.setId, null);
  });

  it('names the merged product canonically rather than picking a shop house style', () => {
    const product = only([
      { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}` },
      { retailer: 'toysrus', title: 'Pokemon TCG Pitch Black ETB' },
    ]);
    assert.equal(product.title, 'Pitch Black Elite Trainer Box');
    assert.equal(product.formatLabel, 'Elite Trainer Box');
  });

  it('leaves each offer the shop\u2019s own words, so a mis-merge is visible on the detail page', () => {
    const product = only([
      { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}` },
      { retailer: 'toysrus', title: 'Pokemon TCG Pitch Black ETB' },
    ]);
    assert.deepEqual(
      product.offers.map((o) => o.title).sort(),
      ['Pokemon TCG Pitch Black ETB', `Pokémon - Cartas TCG - ${ETB}`]
    );
  });
});

describe('flagging the guess', () => {
  it('marks a merge made on an ambiguous format word', () => {
    // Bare "Pack" means a booster pack in one shop and a three-pack bundle in the next.
    const product = only([
      { retailer: 'continente', title: 'Pokémon - Cartas TCG Pitch Black Pack' },
      { retailer: 'toysrus', title: 'Pokemon Pitch Black Pack' },
    ]);
    assert.equal(product.offers.length, 2);
    assert.equal(product.uncertain, true);
  });

  it('does not flag a single listing, because nothing was merged', () => {
    const product = only([{ retailer: 'continente', title: 'Pokémon - Cartas TCG Pitch Black Pack' }]);
    assert.equal(product.formatId, 'pack');
    assert.equal(product.uncertain, false, 'there is no guess to flag until a second shop arrives');
  });

  it('does not flag a merge made on a word that can only mean one thing', () => {
    const product = only([
      { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}` },
      { retailer: 'toysrus', title: 'Pokemon TCG Pitch Black ETB' },
    ]);
    assert.equal(product.uncertain, false);
  });
});

describe('the price on the card', () => {
  it('is the cheapest shop that can actually sell it to you', () => {
    const product = only([
      { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}`, priceEur: 54.99 },
      { retailer: 'toysrus', title: 'Pokemon TCG Pitch Black ETB', priceEur: 44.99, stock: 'out-of-stock' },
    ]);
    assert.equal(product.priceEur, 54.99, 'a price you cannot pay is not the price');
    assert.equal(product.stock, 'in-stock');
  });

  it('falls back to the cheapest known price when nothing is buyable', () => {
    const product = only(
      [
        { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}`, priceEur: 54.99, stock: 'out-of-stock', outOfStockSince: AT },
        { retailer: 'toysrus', title: 'Pokemon TCG Pitch Black ETB', priceEur: 44.99, stock: 'out-of-stock', outOfStockSince: AT },
      ]
    );
    assert.equal(product.stock, 'out-of-stock');
    assert.equal(product.priceEur, 44.99);
  });

  it('is absent rather than invented when no shop published one', () => {
    assert.equal(only([{ retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}` }]).priceEur, undefined);
  });
});

describe('the stock the card asserts', () => {
  it('is in stock the moment any one shop has it', () => {
    const product = only([
      { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}`, stock: 'out-of-stock', outOfStockSince: AT },
      { retailer: 'toysrus', title: 'Pokemon TCG Pitch Black ETB' },
    ]);
    assert.equal(product.stock, 'in-stock');
    assert.equal(product.outOfStockSince, undefined, 'nothing is waiting on a restock');
  });

  it('is out of stock only when a shop positively said so', () => {
    const product = only([{ retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}`, stock: 'unknown' }]);
    assert.equal(product.stock, 'unknown');
  });

  it('dates the sell-out from the last shop to run out, not the first', () => {
    const early = '2026-09-01T09:00:00.000Z';
    const late = '2026-09-28T09:00:00.000Z';
    const product = only([
      { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}`, stock: 'out-of-stock', outOfStockSince: early },
      { retailer: 'toysrus', title: 'Pokemon TCG Pitch Black ETB', stock: 'out-of-stock', outOfStockSince: late },
    ]);
    assert.equal(product.outOfStockSince, late);
  });
});

describe('only what is on the shelf is shown', () => {
  const days = (n: number): string => new Date(Date.parse(AT) + n * 24 * 60 * 60 * 1000).toISOString();
  const soldOut = (since: string): Listing[] => [
    { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}`, stock: 'out-of-stock', outOfStockSince: since },
  ];

  it('keeps a product that sold out recently, because that is the one worth waiting for', () => {
    assert.equal(items(soldOut(AT), AT, days(RECENTLY_OUT_OF_STOCK_DAYS - 1)).length, 1);
  });

  it('drops a product that has been gone longer than the window', () => {
    assert.deepEqual(items(soldOut(AT), AT, days(RECENTLY_OUT_OF_STOCK_DAYS + 1)), []);
  });

  it('keeps an unreadable page visible, because a gap in our reading is not a sell-out', () => {
    const murky: Listing[] = [{ retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}`, stock: 'unknown' }];
    assert.equal(items(murky, AT, days(365)).length, 1);
  });

  it('empties the set out of the feed entirely when its last product ages out', () => {
    const feed = buildFeed(snapshotOf(soldOut(AT)), resolver, new Map(), days(RECENTLY_OUT_OF_STOCK_DAYS + 1));
    assert.deepEqual(feed.sections, [], 'no empty set section is left behind');
    assert.deepEqual(buildCollections(feed, resolver), [], 'and no filter row either');
  });

  it('keeps the set while one of its products is still buyable', () => {
    const mixed: Listing[] = [
      ...soldOut(AT),
      { retailer: 'continente', title: 'Pokémon - Cartas TCG Pitch Black Booster' },
    ];
    const feed = buildFeed(snapshotOf(mixed), resolver, new Map(), days(RECENTLY_OUT_OF_STOCK_DAYS + 1));
    assert.equal(feed.sections.length, 1);
    assert.deepEqual(feed.sections[0]?.items.map((i) => i.formatId), ['booster']);
  });

  it('never shows a delisted listing, however recently it was seen', () => {
    const snapshot = snapshotOf([{ retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}` }]);
    for (const state of Object.values(snapshot.products)) state.stock = 'delisted';
    assert.deepEqual(buildFeed(snapshot, resolver).sections, []);
  });
});

describe('the filter rows', () => {
  it('count products rather than listings, so two shops holding one box is one thing to buy', () => {
    const feed = buildFeed(
      snapshotOf([
        { retailer: 'continente', title: `Pokémon - Cartas TCG - ${ETB}` },
        { retailer: 'toysrus', title: 'Pokemon TCG Pitch Black ETB' },
      ]),
      resolver
    );
    const rows = buildCollections(feed, resolver);
    assert.deepEqual(rows.map((r) => [r.id, r.count]), [['me', 1]]);
  });
});

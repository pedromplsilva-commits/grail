import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Fetched, RetailerProduct } from '../src/domain/types.ts';
import { answersAvailability, applyCrawl, isAlertable } from '../src/watch/changes.ts';
import type { ChangeEvent, Snapshot } from '../src/watch/changes.ts';

const T0 = '2026-09-29T10:00:00.000Z';
const T1 = '2026-09-29T11:00:00.000Z';

const product = (sku: string, inStock?: boolean): RetailerProduct => ({
  retailer: 'continente',
  sku,
  url: `https://www.continente.pt/produto/p-${sku}.html`,
  title: `Pokémon - Cartas TCG Booster ${sku}`,
  ...(inStock === undefined ? {} : { inStock }),
});

const live = (sku: string, inStock?: boolean): Fetched => ({
  state: 'live',
  product: product(sku, inStock),
});
const delisted = (sku: string): Fetched => ({
  state: 'delisted',
  url: `https://www.continente.pt/produto/p-${sku}.html`,
});

/** Runs a cold start then a second crawl, and returns only the second crawl's events. */
function secondCrawl(first: Fetched[], second: Fetched[]): { events: ChangeEvent[]; snapshot: Snapshot } {
  const { snapshot } = applyCrawl(null, first, T0);
  const next = applyCrawl(snapshot, second, T1);
  return { events: next.events, snapshot: next.snapshot };
}

describe('cold start', () => {
  it('seeds silently instead of announcing the whole catalogue', () => {
    const { snapshot, events } = applyCrawl(null, [live('a', true), live('b', false)], T0);
    assert.deepEqual(events, []);
    assert.equal(Object.keys(snapshot.products).length, 2);
    assert.equal(snapshot.products['continente:a']?.stock, 'in-stock');
    assert.equal(snapshot.products['continente:b']?.stock, 'out-of-stock');
  });
});

describe('restock', () => {
  it('fires when a known product goes from out of stock to in stock', () => {
    const { events } = secondCrawl([live('a', false)], [live('a', true)]);
    assert.equal(events.length, 1);
    assert.equal(events[0]?.kind, 'restock');
    assert.equal(isAlertable(events[0] as ChangeEvent), true);
  });

  it('fires when a delisted product comes back buyable', () => {
    const { snapshot } = applyCrawl(null, [live('a', true)], T0);
    const gone = applyCrawl(snapshot, [delisted('a')], T1);
    assert.equal(gone.events[0]?.kind, 'delisted');
    const back = applyCrawl(gone.snapshot, [live('a', true)], T1);
    assert.equal(back.events[0]?.kind, 'restock');
  });

  it('does not fire from unknown stock, because that is our gap and not a change', () => {
    const { events } = secondCrawl([live('a')], [live('a', true)]);
    assert.deepEqual(events, []);
  });

  it('stays silent when nothing changed', () => {
    const { events } = secondCrawl([live('a', true)], [live('a', true)]);
    assert.deepEqual(events, []);
  });
});

describe('new listing', () => {
  it('is alertable only when the product is actually purchasable', () => {
    const { events } = secondCrawl([live('a', true)], [live('a', true), live('b', true), live('c', false)]);
    const byKey = new Map(events.map((e) => [e.key, e]));
    assert.equal(byKey.get('continente:b')?.kind, 'new-listing');
    assert.equal(isAlertable(byKey.get('continente:b') as ChangeEvent), true);
    assert.equal(byKey.get('continente:c')?.kind, 'new-listing');
    assert.equal(isAlertable(byKey.get('continente:c') as ChangeEvent), false);
  });
});

describe('states that never alert', () => {
  it('records selling out without waking anybody', () => {
    const { events } = secondCrawl([live('a', true)], [live('a', false)]);
    assert.equal(events[0]?.kind, 'sold-out');
    assert.equal(isAlertable(events[0] as ChangeEvent), false);
  });

  it('separates delisted from sold out', () => {
    // A product that left the catalogue did not sell out, and must never be drawn as if it had.
    const { events, snapshot } = secondCrawl([live('a', true)], [delisted('a')]);
    assert.equal(events[0]?.kind, 'delisted');
    assert.equal(snapshot.products['continente:a']?.stock, 'delisted');
    assert.equal(isAlertable(events[0] as ChangeEvent), false);
  });

  it('does not repeat a delisting it has already recorded', () => {
    const { snapshot } = applyCrawl(null, [live('a', true)], T0);
    const first = applyCrawl(snapshot, [delisted('a')], T1);
    const again = applyCrawl(first.snapshot, [delisted('a')], T1);
    assert.deepEqual(again.events, []);
  });
});

describe('gaps in a crawl', () => {
  it('leaves a product alone when the crawl did not reach it', () => {
    // Absence of evidence is not a delisting. An unreachable page must not empty the feed.
    const { snapshot } = applyCrawl(null, [live('a', true)], T0);
    const next = applyCrawl(snapshot, [{ state: 'no-product', url: 'x', status: 503 }], T1);
    assert.deepEqual(next.events, []);
    assert.equal(next.snapshot.products['continente:a']?.stock, 'in-stock');
  });

  it('keeps first-seen across crawls', () => {
    const { snapshot } = secondCrawl([live('a', false)], [live('a', true)]);
    assert.equal(snapshot.products['continente:a']?.firstSeenAt, T0);
    assert.equal(snapshot.products['continente:a']?.lastSeenAt, T1);
  });
});

describe('how long a product has been out of stock', () => {
  const T2 = '2026-09-29T12:00:00.000Z';

  it('is stamped on the way out', () => {
    const { snapshot } = secondCrawl([live('a', true)], [live('a', false)]);
    assert.equal(snapshot.products['continente:a']?.outOfStockSince, T1);
  });

  it('is stamped on a cold read that already finds it sold out', () => {
    // The watcher met this one mid-drought. Without a stamp it would sit in the feed forever,
    // because there is no edge left to catch.
    const { snapshot } = applyCrawl(null, [live('a', false)], T0);
    assert.equal(snapshot.products['continente:a']?.outOfStockSince, T0);
  });

  it('holds the original date while the drought continues', () => {
    // It answers "since when", not "as of when" — `lastSeenAt` already answers the latter.
    const cold = applyCrawl(null, [live('a', false)], T0);
    const still = applyCrawl(cold.snapshot, [live('a', false)], T1);
    const yet = applyCrawl(still.snapshot, [live('a', false)], T2);
    assert.equal(yet.snapshot.products['continente:a']?.outOfStockSince, T0);
    assert.equal(yet.snapshot.products['continente:a']?.lastSeenAt, T2);
  });

  it('is cleared the moment it is buyable again', () => {
    const cold = applyCrawl(null, [live('a', false)], T0);
    const back = applyCrawl(cold.snapshot, [live('a', true)], T1);
    assert.equal(back.snapshot.products['continente:a']?.outOfStockSince, undefined);
  });

  it('is not started by a page that published no availability', () => {
    // `unknown` is a gap in our reading, not evidence of a sell-out, and a stamp would age the
    // product out of the feed on the strength of a page we failed to parse.
    const { snapshot } = applyCrawl(null, [live('a')], T0);
    assert.equal(snapshot.products['continente:a']?.outOfStockSince, undefined);
  });

  it('survives a page that stops publishing availability mid-drought', () => {
    const cold = applyCrawl(null, [live('a', false)], T0);
    const murky = applyCrawl(cold.snapshot, [live('a')], T1);
    assert.equal(murky.snapshot.products['continente:a']?.stock, 'unknown');
    assert.equal(murky.snapshot.products['continente:a']?.outOfStockSince, T0);
  });
});

/**
 * Price used to be deliberately eventless. The watch button narrowed that rule rather than
 * repealing it — see the header of `src/watch/changes.ts` — so these tests are about how narrow the
 * opening is, not about price tracking, which still does not exist anywhere in the product.
 */
describe('price', () => {
  const priced = (sku: string, eur: number, inStock = true): Fetched => ({
    state: 'live',
    product: { ...product(sku, inStock), priceEur: eur },
  });

  it('reports a move between two prices we actually read', () => {
    const { events } = secondCrawl([priced('a', 59.99)], [priced('a', 49.99)]);
    assert.equal(events.length, 1);
    assert.deepEqual(
      events.map((e) => (e.kind === 'price-change' ? [e.from, e.to] : e.kind)),
      [[59.99, 49.99]]
    );
  });

  it('reports a rise as readily as a fall', () => {
    // Only reporting the drops would make the silences dishonest to someone deciding whether to
    // wait, which is the question a price watch exists to answer.
    const { events } = secondCrawl([priced('a', 49.99)], [priced('a', 59.99)]);
    assert.equal(events[0]?.kind, 'price-change');
  });

  it('says nothing when a page merely starts or stops publishing a price', () => {
    // A change in what the shop tells us, not in what it charges. "Now 49,99 €, was nothing" is
    // not a sentence worth waking anyone for.
    assert.deepEqual(secondCrawl([live('a', true)], [priced('a', 49.99)]).events, []);
    assert.deepEqual(secondCrawl([priced('a', 49.99)], [live('a', true)]).events, []);
  });

  it('says nothing about a price on something nobody can buy', () => {
    assert.deepEqual(secondCrawl([priced('a', 59.99, false)], [priced('a', 49.99, false)]).events, []);
  });

  it('is swallowed by a restock, which is the bigger news', () => {
    // Otherwise: two notifications about one event, only one of which is the one that matters.
    const { events } = secondCrawl([priced('a', 59.99, false)], [priced('a', 49.99, true)]);
    assert.equal(events.length, 1);
    assert.equal(events[0]?.kind, 'restock');
  });

  it('is still only a field update when the price did not move', () => {
    const { events, snapshot } = secondCrawl([priced('a', 49.99)], [priced('a', 49.99)]);
    assert.deepEqual(events, []);
    assert.equal(snapshot.products['continente:a']?.priceEur, 49.99);
  });

  it('can reach a watcher, but never a notify-when-available one', () => {
    const { events } = secondCrawl([priced('a', 59.99)], [priced('a', 49.99)]);
    const event = events[0] as ChangeEvent;
    assert.equal(isAlertable(event), true, 'worth telling the right person about');
    assert.equal(answersAvailability(event), false, 'a cheaper box you still cannot buy is not news');
  });
});

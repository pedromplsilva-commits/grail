import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

// Aliased: `describe` is also node:test's suite function.
import { describe as summarise } from '../src/notify/dispatch.ts';
import { bannerTitle, notificationFor, notificationsFor, priceLabel } from '../src/notify/payload.ts';
import type { ChangeEvent, ProductState } from '../src/watch/changes.ts';

const root = join(fileURLToPath(import.meta.url), '..', '..');

const state = (over: Partial<ProductState> = {}): ProductState => ({
  retailer: 'continente',
  sku: '1',
  url: 'https://www.continente.pt/produto/p-1.html',
  title: 'Pokémon - Cartas TCG Pitch Black Booster',
  stock: 'in-stock',
  priceEur: 5.99,
  firstSeenAt: '2026-09-30T00:00:00.000Z',
  lastSeenAt: '2026-09-30T00:00:00.000Z',
  ...over,
});

const restock = (over: Partial<ProductState> = {}): ChangeEvent => ({
  kind: 'restock',
  key: 'continente:1',
  state: state(over),
  from: 'out-of-stock',
});

describe('the lock-screen banner', () => {
  it('carries retailer, product, price and buyability, which is the whole contract', () => {
    // EXPERIENCE.md § Information Architecture: all four must be legible "from the lock-screen
    // banner alone, without unlocking". This test is that sentence.
    const n = notificationFor(restock());
    const banner = `${n?.title} ${n?.body}`;
    assert.match(banner, /Continente/, 'retailer');
    assert.match(banner, /Pitch Black Booster/, 'product');
    assert.match(banner, /5,99 €/, 'price');
    assert.match(banner, /in stock/i, 'buyability');
  });

  it('sends a tap into the app, never out to the retailer', () => {
    // A tap must land on the screen that qualifies the stock claim with when we last looked, so the
    // outbound URL must not be in the payload at all — absent, not merely unused.
    const n = notificationFor(restock());
    // Singular `/product/`, matching the route the app registers, with the colon in the
    // `retailer:sku` key encoded so it cannot be read as a path-segment delimiter.
    assert.equal(n?.deepLink, '/product/continente%3A1');
    assert.ok(!JSON.stringify(n).includes('continente.pt'), 'no retailer URL anywhere in the payload');
  });

  it('drops the retailer boilerplate that would otherwise eat the banner', () => {
    assert.equal(bannerTitle('Pokémon - Cartas TCG - Pitch Black Ckecklane Blister'), 'Pitch Black Ckecklane Blister');
    assert.equal(bannerTitle('Pokémon - Cartas TCG Pitch Black Booster'), 'Pitch Black Booster');
    // The one title in the live set that uses an en-dash and a colon instead.
    assert.equal(bannerTitle('Pokémon – Cartas TCG: Booster Perfect Order'), 'Booster Perfect Order');
    // Real data, real double space.
    assert.equal(bannerTitle('Pokémon - Cartas TCG Mega Brave  - Versão Japonesa'), 'Mega Brave - Versão Japonesa');
  });

  it('keeps the print run, because it decides whether the reader wants this at all', () => {
    assert.match(bannerTitle('Pokémon - Cartas TCG Cyber Judge - Versão Japonesa'), /Versão Japonesa/);
  });

  it('leaves a title alone when stripping would empty it', () => {
    assert.equal(bannerTitle('Pokémon - Cartas TCG'), 'Pokémon - Cartas TCG');
  });

  it('shortens every one of the 26 live titles without emptying any', () => {
    const live = JSON.parse(
      readFileSync(join(root, 'test/fixtures/continente-live.json'), 'utf8')
    ) as Array<{ title: string }>;
    for (const { title } of live) {
      const short = bannerTitle(title);
      assert.ok(short.length > 0, title);
      assert.ok(short.length < title.length, `not shortened: ${title}`);
      assert.ok(!/cartas tcg/i.test(short), `boilerplate survived: ${short}`);
    }
  });
});

describe('the price on the banner', () => {
  it('reads the way a Portuguese price is written', () => {
    assert.equal(priceLabel(5.99), '5,99 €');
    assert.equal(priceLabel(70), '70,00 €');
  });

  it('says so plainly when the retailer published none', () => {
    // Silence would read as free. The contract requires price to be legible; "not listed" is the
    // honest way to keep that true when there is nothing to show.
    assert.equal(priceLabel(undefined), 'price not listed');
    // `exactOptionalPropertyTypes` is on, so the absent price is genuinely absent, not set to
    // undefined — which is the shape `applyCrawl` actually produces.
    const { priceEur: _omitted, ...unpriced } = state();
    const event: ChangeEvent = { kind: 'restock', key: 'continente:1', state: unpriced, from: 'out-of-stock' };
    assert.match(notificationFor(event)?.body ?? '', /price not listed/);
  });
});

describe('what earns a notification', () => {
  it('announces a restock and a purchasable new listing, and nothing else', () => {
    const events: ChangeEvent[] = [
      restock(),
      { kind: 'new-listing', key: 'continente:2', state: state({ sku: '2' }), purchasable: true },
      { kind: 'new-listing', key: 'continente:3', state: state({ sku: '3' }), purchasable: false },
      { kind: 'sold-out', key: 'continente:4', state: state({ sku: '4', stock: 'out-of-stock' }) },
      { kind: 'delisted', key: 'continente:5', state: state({ sku: '5', stock: 'delisted' }) },
    ];
    assert.deepEqual(
      notificationsFor(events).map((n) => n.key),
      ['continente:1', 'continente:2']
    );
  });

  it('distinguishes a return from a first sighting, since they are different news', () => {
    assert.match(notificationFor(restock())?.title ?? '', /^Back in stock/);
    assert.match(
      notificationFor({ kind: 'new-listing', key: 'continente:2', state: state(), purchasable: true })?.title ?? '',
      /^New at/
    );
  });
});

// The one line both watch scripts print. It is the only delivery feedback an operator gets, so each
// outcome has to be distinguishable from the others — "nothing was sent" has several different
// causes and they want different answers.
describe('dispatch summary', () => {
  it('says nobody is watching rather than printing a bare zero', () => {
    // Since the watch button this is the *normal* result of an alertable pass, so the line has to
    // read as the system working. "pushed 0" after a real restock looks like an outage.
    assert.match(summarise({ handsets: 0, unwatched: 4, sent: 0, failed: 0, dropped: 0 }), /nobody is watching/);
    assert.match(summarise({ handsets: 0, unwatched: 4, sent: 0, failed: 0, dropped: 0 }), /4 unwatched/);
  });

  it('names the cause when delivery itself failed', () => {
    assert.equal(
      summarise({ handsets: 3, unwatched: 0, sent: 0, failed: 3, dropped: 0, error: 'Expo 502' }),
      'push failed: Expo 502'
    );
  });

  it('reports who was reached, alongside what nobody wanted', () => {
    assert.equal(
      summarise({ handsets: 2, unwatched: 0, sent: 2, failed: 0, dropped: 0 }),
      'pushed 2 to 2 handset(s), failed 0'
    );
    assert.equal(
      summarise({ handsets: 3, unwatched: 5, sent: 1, failed: 1, dropped: 1 }),
      'pushed 1 to 3 handset(s), failed 1, dropped 1 dead handset(s) (5 unwatched)'
    );
  });
});

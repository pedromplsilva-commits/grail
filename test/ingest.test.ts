import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import { continente, crawl, discoverUrls, fetchProduct, refresh, slugTitle, tcgCandidates } from '../src/ingest/continente.ts';
import type { Http, HttpResponse } from '../src/ingest/http.ts';
import { parseProduct } from '../src/ingest/jsonld.ts';
import { isPokemon, isSitemapIndex, isTcgProduct, parseLocs } from '../src/ingest/sitemap.ts';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const fixture = (p: string): string => readFileSync(join(root, 'test/fixtures', p), 'utf8');

/** Real artifacts captured by the 2026-09-29 spike. Nothing here is invented. */
const sitemapIndex = fixture('continente-sitemap-index.xml');
const productPage = fixture('continente-product-page.html');

/** Serves canned responses and records what was asked for, so politeness is observable. */
function stubHttp(routes: Record<string, Partial<HttpResponse>>): Http & { calls: string[] } {
  const calls: string[] = [];
  const answer = (url: string, method: string): HttpResponse => {
    calls.push(`${method} ${url}`);
    const r = routes[url] ?? { status: 404 };
    return { status: r.status ?? 200, location: r.location ?? '', body: r.body ?? '' };
  };
  return {
    calls,
    get: async (url) => answer(url, 'GET'),
    // Continente returns an empty body with its 302, and the stub must behave the same way or the
    // tests would be verifying against a politer server than the real one.
    getManual: async (url) => {
      const r = answer(url, 'GET*');
      return r.status >= 300 && r.status < 400 ? { ...r, body: '' } : r;
    },
  };
}

describe('sitemap parsing', () => {
  it('reads the real continente sitemap index', () => {
    assert.equal(isSitemapIndex(sitemapIndex), true);
    const locs = parseLocs(sitemapIndex);
    assert.ok(locs.length > 0);
    assert.ok(locs.every((l) => l.startsWith('https://')));
  });

  it('recovers a title from a product slug', () => {
    const url = 'https://www.continente.pt/produto/cartas-pokemon-tcg-booster-perfect-order-8763460.html';
    assert.equal(slugTitle(url), 'cartas pokemon tcg booster perfect order');
  });

  it('admits trading cards and rejects the rest of the Pokémon shelf', () => {
    assert.equal(isTcgProduct('cartas pokemon tcg booster perfect order'), true);
    assert.equal(isTcgProduct('pokemon elite trainer box pitch black'), true);
    assert.equal(isTcgProduct('peluche pokemon pikachu 30cm'), false);
    assert.equal(isTcgProduct('puzzle pokemon 500 pecas'), false);
  });

  it('narrows to product URLs only', () => {
    const urls = [
      'https://www.continente.pt/produto/cartas-pokemon-tcg-booster-1.html',
      'https://www.continente.pt/brinquedos/pokemon-tcg/', // a category page, not a product
      'https://www.continente.pt/produto/peluche-pokemon-2.html',
    ];
    assert.deepEqual(tcgCandidates(urls), [urls[0]]);
  });

  it('claims its own product pages and nothing else', () => {
    // `owns` is what routes a refresh, and the snapshot hands it bare strings. A `/produto/` test
    // alone would claim another store that happens to use the same Portuguese word for "product".
    const r = continente(stubHttp({}));
    assert.equal(r.owns('https://www.continente.pt/produto/cartas-pokemon-tcg-booster-1.html'), true);
    assert.equal(r.owns('https://www.continente.pt/brinquedos/pokemon-tcg/'), false);
    assert.equal(r.owns('https://www.centroxogo.pt/produto/pokemon-tcg-pitch-black-1.html'), false);
    assert.equal(r.name, 'continente');
  });

  it('requires a Pokémon signal, because the card words alone match half the catalogue', () => {
    // Measured against the real sitemap: without this gate the candidate list goes 52 → 254.
    // Every one of these is a real continente product that `isTcgProduct` admits on its own.
    for (const title of [
      'champo antiqueda growth booster loreal paris elvive',
      'assento auto i size 125 150cm isofix happy booster happy bear',
      'fita isoladora blister 15mmx10mts preta tesa',
      'uno   jogo de cartas uno no mercy',
      'cartas picantes de vi keeland e penelope ward',
    ]) {
      assert.equal(isTcgProduct(title), true, `${title} looks card-ish`);
      assert.equal(isPokemon(title), false, `${title} is not Pokémon`);
    }
  });

  it('leaves other trading card games alone', () => {
    // Real products. They are trading cards, but they are not this app's subject.
    const urls = [
      'https://www.continente.pt/produto/ravensburger-cartas-tcg-disney-lorcana-booster-set-reign-of-jafar-1.html',
      'https://www.continente.pt/produto/monopoly-cartas-tcg-panini-prizm-fifa-world-cup-booster-box-2.html',
    ];
    assert.deepEqual(tcgCandidates(urls), []);
  });

  it('keeps the cards and drops the rest of the Pokémon shelf', () => {
    const keep = 'https://www.continente.pt/produto/pokemon-cartas-tcg-pitch-black-booster-1.html';
    const drop = [
      'https://www.continente.pt/produto/lancheira-pokemon-2.html',
      'https://www.continente.pt/produto/funko-figura-pokemon-pikachu-3.html',
      'https://www.continente.pt/produto/lego-pokemon-eevee-72151-4.html',
    ];
    assert.deepEqual(tcgCandidates([keep, ...drop]), [keep]);
  });
});

describe('JSON-LD extraction from a real product page', () => {
  const p = parseProduct(productPage, 'https://example.test/p', 'continente');

  it('finds the product', () => {
    assert.ok(p);
  });

  it('reads title, sku, price and stock', () => {
    assert.equal(p?.title, 'Pokémon – Cartas TCG: Booster Perfect Order');
    assert.equal(p?.sku, '8763460');
    assert.equal(p?.priceEur, 5.99);
    assert.equal(p?.inStock, false); // the captured page really was OutOfStock
    assert.match(p?.imageUrl ?? '', /^https:\/\/www\.continente\.pt\/dw\/image/);
  });

  it('carries no GTIN, because continente publishes none', () => {
    // Rung 1 of the matching ladder is therefore dead on this retailer. Confirmed, not assumed.
    assert.equal(p?.gtin, undefined);
  });

  it('returns null rather than a hollow product when there is no JSON-LD', () => {
    assert.equal(parseProduct('<html><body>nothing here</body></html>', 'u', 'continente'), null);
  });

  it('survives a malformed block next to a good one', () => {
    const html = `<script type="application/ld+json">{ not json </script>${productPage}`;
    assert.equal(parseProduct(html, 'u', 'continente')?.sku, '8763460');
  });

  it('unwraps @graph and array envelopes', () => {
    const html = `<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Product"],"name":"X","sku":"1","offers":{"price":2,"availability":"https://schema.org/InStock"}}]}</script>`;
    const q = parseProduct(html, 'u', 'continente');
    assert.equal(q?.title, 'X');
    assert.equal(q?.inStock, true);
  });
});

describe('delisting', () => {
  const url = 'https://www.continente.pt/produto/gone-1.html';

  it('reads a 302 to the homepage as delisted, not as out of stock', async () => {
    // EXPERIENCE.md Q16: a delisted product has no stock state. Half of the sitemap's TCG URLs
    // were in this state when the spike ran, so this is the common case, not the edge case.
    const http = stubHttp({ [url]: { status: 302, location: 'https://www.continente.pt/' } });
    assert.equal((await fetchProduct(http, url)).state, 'delisted');
  });

  it('costs exactly one request per product, live or dead', async () => {
    // The 1.5s politeness interval makes request count the whole cost model: one request per
    // product is what puts a full refresh under 90s and a 10-minute cadence within reach.
    const liveUrl = 'https://www.continente.pt/produto/here-2.html';
    const http = stubHttp({
      [url]: { status: 302, location: 'https://www.continente.pt/' },
      [liveUrl]: { status: 200, body: productPage },
    });
    await fetchProduct(http, url);
    await fetchProduct(http, liveUrl);
    assert.equal(http.calls.length, 2);
  });
});

describe('walking the sitemap index', () => {
  const index = 'https://www.continente.pt/sitemap_index.xml';
  const products = 'https://www.continente.pt/sitemap-custom_sitemap_1-product.xml';
  const images = 'https://www.continente.pt/sitemap-custom_sitemap_2-image.xml';
  const url = 'https://www.continente.pt/produto/pokemon-cartas-tcg-pitch-black-booster-1.html';
  const loc = (u: string): string => `<url><loc>${u}</loc></url>`;

  /** Continente publishes each product block twice: once as `-product`, once as `-image`. */
  const routes = {
    [index]: {
      body: `<sitemapindex>${[products, images].map((u) => `<sitemap><loc>${u}</loc></sitemap>`).join('')}</sitemapindex>`,
    },
    [products]: { body: `<urlset>${loc(url)}</urlset>` },
    [images]: { body: `<urlset>${loc(url)}</urlset>` },
  };

  it('returns each product URL once, however many sitemaps list it', async () => {
    // Before dedup a crawl fetched all 254 candidates twice — 127 wasted requests at 1.5s each.
    assert.deepEqual(await discoverUrls(stubHttp(routes)), [url]);
  });

  it('does not download the image sitemaps, which carry 56 MB and no new URL', async () => {
    const http = stubHttp(routes);
    await discoverUrls(http);
    assert.ok(!http.calls.some((c) => c.includes(images)));
  });
});

describe('a pass that hits a network blip', () => {
  it('loses the one product, not the whole crawl', async () => {
    // Observed in a real run: a single transient `fetch failed` threw away 51 good results.
    const good = 'https://www.continente.pt/produto/pokemon-cartas-tcg-booster-1.html';
    const bad = 'https://www.continente.pt/produto/pokemon-cartas-tcg-booster-2.html';
    const base = stubHttp({ [good]: { status: 200, body: productPage } });
    const flaky: Http = {
      get: base.get,
      getManual: async (url) => {
        if (url === bad) throw new TypeError('fetch failed');
        return base.getManual(url);
      },
    };

    const results = await refresh(flaky, [bad, good]);
    // The blip is reported as "no evidence" (status 0), which applyCrawl leaves alone.
    assert.deepEqual(results[0], { state: 'no-product', url: bad, status: 0 });
    assert.equal(results[1]?.state, 'live');
  });
});

describe('a full crawl over the real sitemap shape', () => {
  const index = 'https://www.continente.pt/sitemap_index.xml';
  const child = 'https://www.continente.pt/sitemap_products_1.xml';
  const liveUrl = 'https://www.continente.pt/produto/cartas-pokemon-tcg-booster-perfect-order-1.html';
  const deadUrl = 'https://www.continente.pt/produto/cartas-pokemon-tcg-booster-chaos-rising-2.html';
  const plushUrl = 'https://www.continente.pt/produto/peluche-pokemon-pikachu-3.html';

  const loc = (u: string): string => `<url><loc>${u}</loc></url>`;
  const http = stubHttp({
    [index]: { body: `<sitemapindex><sitemap><loc>${child}</loc></sitemap></sitemapindex>` },
    [child]: { body: `<urlset>${[liveUrl, deadUrl, plushUrl].map(loc).join('')}</urlset>` },
    [liveUrl]: { status: 200, body: productPage },
    [deadUrl]: { status: 302, location: 'https://www.continente.pt/' },
  });

  it('discovers, filters and classifies in one pass', async () => {
    const results = await crawl(http);
    assert.deepEqual(
      results.map((r) => r.state),
      ['live', 'delisted']
    );
  });

  it('never requests the products it filtered out', () => {
    assert.ok(!http.calls.some((c) => c.includes(plushUrl)));
  });
});

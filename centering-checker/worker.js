// Proxy for the card centering checker, run as a Cloudflare Worker (free plan is enough).
// It keeps your AI key on the server, so the key is never put in the page.
//
// Settings (Worker → Settings → Variables and Secrets). Set ONE of the two AI keys:
//   GEMINI_API_KEY     (secret)   FREE: key from aistudio.google.com, no card needed
//   ANTHROPIC_API_KEY  (secret)   paid: key from console.anthropic.com
//   MODEL              (optional) Gemini: comma-separated list tried in order when one is busy
//                      (default gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3.6-flash); Claude: default claude-sonnet-5-5
//   ALLOWED_ORIGIN     (optional) defaults to https://pedromplsilva-commits.github.io
//   POKEMONTCG_KEY     (secret, optional)  free key from dev.pokemontcg.io, for a higher daily limit
//   EBAY_CLIENT_ID     (secret, optional)  free eBay developer keys (Production App ID and Cert ID),
//   EBAY_CLIENT_SECRET (secret, optional)  needed for eBay link import, because ebay.com blocks the proxy
//
// Routes used by the page:
//   POST /vision   {prompt, images:[base64 jpeg]} -> the JSON Claude replies with
//   GET  /lookup   ?name=&number=&set=            -> {id, name, set, number, rarity, year, price}
//   GET  /listing  ?url=                          -> {images:[urls]}  (link import)
//   GET  /img      ?u=                            -> the image bytes   (link import)
//   GET  /prices   ?name=&number=&set=            -> raw (Cardmarket EUR / TCGplayer USD) and graded sale prices
//
// Prices: raw prices come from pokemontcg.io (Cardmarket + TCGplayer). Graded prices (PSA, CGC, BGS, TAG) come
// from PokeInvest, which uses real completed sales; it needs no key (about 30 lookups a day), or set
//   POKEINVEST_KEY     (secret, optional)  free key from pokeinvest.io (1,000 lookups a month)
// Answers are cached for 12 hours, so the same card costs one lookup a day at most.

const DEFAULT_ORIGIN = 'https://pedromplsilva-commits.github.io';
const DEFAULT_CLAUDE = 'claude-sonnet-5-5';
const DEFAULT_GEMINI = 'gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3.6-flash';
const MAX_BODY = 8 * 1024 * 1024;

export default {
  async fetch(req, env) {
    const allowed = (env.ALLOWED_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': allowed,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin',
    };
    const json = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    // public health check (no API calls, no secrets): open /ping in a browser to see what this worker can do
    if (new URL(req.url).pathname === '/ping') return new Response(JSON.stringify({ ok: true, version: '2026-12-18', prices: true, gradedKey: !!env.POKEINVEST_KEY, ai: !!(env.GEMINI_API_KEY || env.ANTHROPIC_API_KEY), allowedOrigin: allowed }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    // Only your own page may use the proxy, so others can't spend your API credit from a browser.
    if (origin !== allowed) return json({ error: 'origin not allowed' }, 403);

    const url = new URL(req.url);
    try {
      if (url.pathname === '/vision' && req.method === 'POST') return json(await vision(req, env));
      if (url.pathname === '/lookup') return json(await lookup(url.searchParams, env));
      if (url.pathname === '/prices') return json(await cached(req, () => prices(url.searchParams, env)));
      if (url.pathname === '/listing') {
        // Remember each listing's photos for a day, so trying it again doesn't hit the site again.
        const key = new Request('https://cache.card-proxy/listing-v2?u=' + encodeURIComponent(url.searchParams.get('url') || ''));
        const hit = await caches.default.match(key).catch(() => null);
        if (hit) return json(await hit.json());
        const data = await listing(url.searchParams.get('url'), env);
        if (data.images && data.images.length)
          await caches.default.put(key, new Response(JSON.stringify(data), { headers: { 'Cache-Control': 'max-age=86400' } })).catch(() => {});
        return json(data);
      }
      if (url.pathname === '/img') return await image(url.searchParams.get('u'), cors);
      return json({ error: 'not found' }, 404);
    } catch (e) {
      console.error(url.pathname, (e && e.message) || e);
      return json({ error: String((e && e.message) || e) }, 502);
    }
  },
};

async function vision(req, env) {
  if (!env.GEMINI_API_KEY && !env.ANTHROPIC_API_KEY) throw new Error('no AI key is set on the worker');
  const len = +req.headers.get('Content-Length') || 0;
  if (len > MAX_BODY) throw new Error('request too large');
  const { prompt, images } = await req.json();
  if (typeof prompt !== 'string' || !Array.isArray(images) || !images.length || images.length > 4)
    throw new Error('bad request');
  const text = env.GEMINI_API_KEY ? await askGemini(prompt, images, env) : await askClaude(prompt, images, env);
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('no JSON in reply');
  return JSON.parse(m[0]);
}

async function askGemini(prompt, images, env) {
  const models = (env.MODEL || DEFAULT_GEMINI).split(',').map((m) => m.trim()).filter(Boolean);
  const parts = images.map((data) => ({ inline_data: { mime_type: 'image/jpeg', data } }));
  parts.push({ text: prompt });
  // No maxOutputTokens: Gemini 3 "thinks" first, and those thinking tokens count as output.
  // A low cap cut the reply off before any JSON was written. Low thinking keeps it fast.
  const makeBody = (thinking) =>
    JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        ...(thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
      },
    });
  let lastError = 'Gemini did not answer';
  // Free models are often overloaded: when one is busy or slow, move straight on to the next.
  for (const model of models) {
    let thinking = true;
    for (let attempt = 0; attempt < 3; attempt++) {
      let r;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
          body: makeBody(thinking),
          signal: AbortSignal.timeout(20000),
        });
      } catch (e) {
        lastError = model + ' timed out';
        console.error(lastError);
        break;
      }
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        const c = j.candidates && j.candidates[0];
        const text = ((c && c.content && c.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
        if (text.includes('{')) return text;
        lastError = model + ' gave no answer (' + ((c && c.finishReason) || (j.promptFeedback && j.promptFeedback.blockReason) || 'empty') + ')';
        console.error(lastError);
        continue;
      }
      lastError = (j.error && j.error.message) || 'Gemini API error ' + r.status;
      console.error(model, r.status, lastError);
      if (r.status === 400 && thinking && /thinking/i.test(lastError)) { thinking = false; attempt--; continue; }
      if (r.status === 404) break; // model name not available: go to the next model
      if (r.status !== 429 && r.status !== 500 && r.status !== 503) throw new Error(lastError);
      break; // busy: try the next model
    }
  }
  throw new Error(lastError);
}

async function askClaude(prompt, images, env) {
  const content = images.map((data) => ({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data },
  }));
  content.push({ type: 'text', text: prompt });

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: env.MODEL || DEFAULT_CLAUDE,
      max_tokens: 1024,
      temperature: 0,
      messages: [{ role: 'user', content }],
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || 'Anthropic API error ' + r.status);
  return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}

async function lookup(p, env) {
  const name = (p.get('name') || '').replace(/"/g, '').trim();
  if (!name) return {};
  const num = (p.get('number') || '').split('/')[0].replace(/[^A-Za-z0-9]/g, '');
  const setName = (p.get('set') || '').toLowerCase();
  const q = `name:"${name}"` + (num ? ` number:${num}` : '');
  const headers = env.POKEMONTCG_KEY ? { 'X-Api-Key': env.POKEMONTCG_KEY } : {};
  const r = await fetch('https://api.pokemontcg.io/v2/cards?pageSize=20&q=' + encodeURIComponent(q), { headers });
  if (!r.ok) return {};
  const cards = (await r.json()).data || [];
  if (!cards.length) return {};
  const card = cards.find((c) => setName && c.set && c.set.name.toLowerCase() === setName) || cards[0];
  const prices = (card.tcgplayer && card.tcgplayer.prices) || {};
  const first = Object.values(prices).find((v) => v && v.market != null);
  return {
    id: card.id,
    name: card.name,
    set: card.set && card.set.name,
    number: card.number,
    rarity: card.rarity,
    year: card.set && card.set.releaseDate ? card.set.releaseDate.slice(0, 4) : undefined,
    price: first ? first.market.toFixed(2) : undefined,
  };
}

// ---------- prices ----------
async function cached(req, make) {
  const cache = caches.default, key = new Request(new URL(req.url).toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const v = await make();
  if (v && !v.error) await cache.put(key, new Response(JSON.stringify(v), { headers: { 'Cache-Control': 'max-age=43200', 'Content-Type': 'application/json' } }));
  return v;
}
async function usdToEur() {
  try { const r = await fetch('https://api.frankfurter.app/latest?from=USD&to=EUR'); const j = await r.json(); return j.rates && j.rates.EUR || null } catch (e) { return null }
}
async function prices(p, env) {
  const name = (p.get('name') || '').trim(), num = (p.get('number') || '').split('/')[0].trim(), set = (p.get('set') || '').trim();
  if (!name) return { error: 'name needed' };
  const [raw, graded, fx] = await Promise.all([
    lookupRaw(name, num, set, env).catch(() => null),
    pokeinvest([name, set, num].filter(Boolean).join(' '), env).catch(() => null),
    usdToEur(),
  ]);
  return { raw, graded, eurPerUsd: fx, at: new Date().toISOString() };
}
async function lookupRaw(name, num, set, env) {
  const q = `name:"${name.replace(/"/g, '')}"` + (num ? ` number:${num.replace(/[^A-Za-z0-9]/g, '')}` : '');
  const headers = env.POKEMONTCG_KEY ? { 'X-Api-Key': env.POKEMONTCG_KEY } : {};
  const r = await fetch('https://api.pokemontcg.io/v2/cards?pageSize=20&q=' + encodeURIComponent(q), { headers });
  if (!r.ok) return null;
  const cards = (await r.json()).data || [];
  const c = cards.find((x) => set && x.set && x.set.name.toLowerCase() === set.toLowerCase()) || cards[0];
  if (!c) return null;
  const cm = c.cardmarket && c.cardmarket.prices || {}, tp = c.tcgplayer && c.tcgplayer.prices || {};
  const t = Object.values(tp).find((v) => v && v.market != null);
  return { id: c.id, set: c.set && c.set.name, eur: cm.trendPrice ?? cm.averageSellPrice ?? cm.avg30 ?? null, eurAvg30: cm.avg30 ?? null,
    usd: t ? t.market : null, cardmarketUrl: c.cardmarket && c.cardmarket.url, tcgplayerUrl: c.tcgplayer && c.tcgplayer.url, updated: c.cardmarket && c.cardmarket.updatedAt };
}
async function pokeinvest(q, env) {
  const base = 'https://www.pokeinvest.io/api';
  let j;
  if (env.POKEINVEST_KEY) {
    const h = { 'X-API-Key': env.POKEINVEST_KEY };
    const s = await (await fetch(base + '/search?q=' + encodeURIComponent(q), { headers: h })).json();
    const first = Array.isArray(s) ? s[0] : (s.results || s.cards || [])[0];
    const id = first && (first.pokeinvest_id || first.id);
    if (!id) return null;
    const r = await fetch(base + '/prices/' + encodeURIComponent(id), { headers: h });
    if (!r.ok) return null; j = await r.json();
  } else {
    const r = await fetch(base + '/price?q=' + encodeURIComponent(q));
    if (!r.ok) return null; j = await r.json();
  }
  if (!j) return null;
  const g = (j.graded || []).map((x) => ({ grader: x.grader, grade: String(x.grade), usd: x.median_usd, sales: x.sales, days: x.window_days }));
  return { name: j.name, set: j.set_name, rawUsd: j.ungraded && j.ungraded.median_usd, graded: g, population: j.population || null, source: 'PokeInvest' };
}

function checkUrl(u) {
  const url = new URL(u);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('bad url');
  return url;
}

// ---------- eBay: official Browse API (eBay blocks fetching its listing pages from servers) ----------
let ebayToken = null, ebayTokenUntil = 0;
async function ebayAuth(env) {
  if (ebayToken && Date.now() < ebayTokenUntil) return ebayToken;
  const r = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + btoa(String(env.EBAY_CLIENT_ID).trim() + ':' + String(env.EBAY_CLIENT_SECRET).trim()),
    },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('eBay sign-in failed: ' + (j.error_description || j.error || r.status));
  ebayToken = j.access_token;
  ebayTokenUntil = Date.now() + ((j.expires_in || 7200) - 300) * 1000;
  return ebayToken;
}

async function ebayItemId(url) {
  let m = url.pathname.match(/\/itm\/(?:[^/]+\/)?(\d{9,15})/) || url.search.match(/[?&]item=(\d{9,15})/);
  if (m) return m[1];
  // Share links such as ebay.io/m/... or ebay.to/... redirect to the listing.
  if (/(^|\.)(ebay\.io|ebay\.to)$/.test(url.hostname) || /^\/(m|e)\//.test(url.pathname)) {
    let next = url.href;
    for (let i = 0; i < 5; i++) {
      const r = await fetch(next, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
      const loc = r.headers.get('Location');
      if (!loc) break;
      next = new URL(loc, next).href;
      m = next.match(/\/itm\/(?:[^/?#]+\/)?(\d{9,15})/) || next.match(/[?&](?:item|itm)=(\d{9,15})/);
      if (m) return m[1];
    }
  }
  return null;
}

async function ebayImages(url, env) {
  const id = await ebayItemId(url);
  if (!id) throw new Error("couldn't find the eBay item number in that link");
  const token = await ebayAuth(env);
  const headers = { Authorization: 'Bearer ' + token, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' };
  const api = 'https://api.ebay.com/buy/browse/v1/item/';
  let r = await fetch(api + 'get_item_by_legacy_id?legacy_item_id=' + id, { headers });
  let j = await r.json().catch(() => ({}));
  let items = r.ok ? [j] : [];
  if (!r.ok) {
    // A listing with variations (several cards in one listing) is an "item group".
    const g = await fetch(api + 'get_items_by_item_group?item_group_id=' + id, { headers });
    const gj = await g.json().catch(() => ({}));
    if (g.ok && gj.items) items = gj.items;
    else throw new Error('eBay: ' + ((j.errors && j.errors[0] && j.errors[0].message) || 'listing not found (' + r.status + ')'));
  }
  const imgs = [];
  for (const it of items) {
    if (it.image && it.image.imageUrl) imgs.push(it.image.imageUrl);
    for (const a of it.additionalImages || []) if (a.imageUrl) imgs.push(a.imageUrl);
  }
  const images = [...new Set(imgs.map((s) => s.replace(/\/s-l\d+(\.\w+)/, '/s-l1600$1')))].slice(0, 24);
  return { images, title: items[0] && items[0].title };
}

// Vinted serves every photo in several sizes under images1.vinted.net/t/<photo id>/<size>/...
// Item photos come in portrait sizes (70x100, 150x210, 310x430); the seller's profile picture
// comes in square sizes (50x50, 100x100, 310x310...). Keep the f800 copy of each item photo.
function vintedPhotos(html) {
  const groups = new Map();
  for (const m of html.matchAll(/https?:\/\/images\d*\.vinted\.net\/t\/([^/"'\s]+)\/([^/"'\s]+)\/[^"'\s<>()\\]+/g)) {
    const [u, id, size] = m;
    if (!groups.has(id)) groups.set(id, { sizes: new Set(), big: null });
    const g = groups.get(id);
    g.sizes.add(size);
    if (/^f\d+$/.test(size) && (!g.big || +size.slice(1) > +g.big.size.slice(1))) g.big = { u: u.replace(/&amp;/g, '&'), size };
  }
  const out = [];
  for (const g of groups.values()) {
    const square = [...g.sizes].some((z) => { const d = z.match(/^(\d+)x(\d+)$/); return d && d[1] === d[2]; });
    if (!square && g.big) out.push(g.big.u);
  }
  return out.slice(0, 24);
}

async function listing(u, env = {}) {
  const url = checkUrl(u);
  if (/(^|\.)(ebay\.[a-z.]+|ebay\.io|ebay\.to)$/.test(url.hostname) && !/ebayimg/.test(url.hostname)) {
    if (env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET) return await ebayImages(url, env);
    throw new Error('eBay blocks the proxy from opening listing pages, so eBay import needs free eBay API keys on the proxy (see PROXY.md)');
  }
  // A direct photo link (images1.vinted.net/... or i.ebayimg.com/...) needs no listing page.
  if (/(^|\.)(vinted\.net|ebayimg\.com)$/.test(url.hostname))
    return { images: [url.href.replace(/\/s-l\d+(\.\w+)/, '/s-l1600$1')], title: 'photo link' };
  // Vinted rate-limits requests (HTTP 429), sometimes only for a few seconds: wait as long as
  // it asks (Retry-After, up to 8 s) and try again, at most twice.
  // Vinted sometimes refuses requests from Cloudflare's servers: then read the page through Jina's page reader
  if (/(^|\.)vinted\./.test(url.hostname)) {
    let direct = null; try { direct = await fetchListing(url) } catch (e) { direct = { error: e } }
    if (direct && direct.html) { const im = vintedPhotos(direct.html); if (im.length) return { images: im } }
    try { const t = await (await fetch('https://r.jina.ai/' + url.href, { headers: { Accept: 'text/plain' } })).text(); const im = vintedPhotos(t.replace(/\\u002F/gi, '/')); if (im.length) return { images: im, via: 'reader' } } catch (e) {}
    throw (direct && direct.error) || new Error('no photos found on the Vinted page');
  }
  const got = await fetchListing(url);
  return parseListing(url, got.html);
}
async function fetchListing(url) {
  let r;
  for (let attempt = 0; attempt < 3; attempt++) {
    r = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-GB,en;q=0.9,pt;q=0.8',
      },
    });
    if (r.status !== 429 || attempt === 2) break;
    const wait = Math.min(8, Math.max(2, parseInt(r.headers.get('Retry-After'), 10) || 3 * (attempt + 1)));
    await new Promise((res) => setTimeout(res, wait * 1000));
  }
  if (r.status === 429) throw new Error(url.hostname + ' is limiting requests from the proxy right now. Try again in a few minutes');
  if (r.status === 403) throw new Error(url.hostname + ' doesn\'t allow its pages to be fetched by the proxy');
  if (!r.ok) throw new Error('listing returned ' + r.status);
  return { html: (await r.text()).slice(0, 3_000_000).replace(/\\u002F/gi, '/').replace(/\\\//g, '/') };
}
function parseListing(url, html) {
  const found = new Set();
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)[^"']*["'][^>]+content=["']([^"']+)/gi)) found.add(m[1]);
  for (const m of html.matchAll(/https?:\/\/[^"'\s<>()]+?\.(?:jpe?g|png|webp)(?:\?[^"'\s<>()]*)?/gi)) found.add(m[0]);
  // The listing's own photos, from its structured data (schema.org Product): this leaves out
  // the seller's profile picture and photos of other listings shown on the page.
  const own = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (o) => {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o)) return o.forEach(walk);
        const t = [].concat(o['@type'] || []);
        if (t.includes('Product') && o.image) for (const im of [].concat(o.image)) own.push(typeof im === 'string' ? im : im && (im.url || im.contentUrl));
        if (o['@graph']) walk(o['@graph']);
      };
      walk(JSON.parse(m[1]));
    } catch (e) {}
  }
  if (/(^|\.)vinted\./.test(url.hostname)) return { images: vintedPhotos(html) };
  const ownImgs = own.filter(Boolean).map((s) => s.replace(/&amp;/g, '&'));
  if (ownImgs.length) { found.clear(); ownImgs.forEach((s) => found.add(s)); }
  let images = [...found]
    .map((s) => s.replace(/&amp;/g, '&').replace(/\\u002F/g, '/'))
    .filter((s) => !/sprite|icon|logo|avatar|favicon/i.test(s))
    .map((s) => new URL(s, url).href);
  const host = url.hostname;
  if (/(^|\.)ebay\./.test(host)) {
    // The listing's own gallery is shown at s-l1600; other listings' thumbnails use smaller sizes.
    const big = images.filter((s) => /i\.ebayimg\.com\/images\/g\/[^/]+\/s-l1600/.test(s));
    images = big.length ? big : images.filter((s) => /i\.ebayimg\.com/.test(s)).map((s) => s.replace(/s-l\d+(\.\w+)/, 's-l1600$1'));
  } else if (/(^|\.)vinted\./.test(host)) {
    // Item photos live on *.vinted.net; ask for the largest size and drop profile pictures.
    images = images
      .filter((s) => /vinted\.net\//.test(s) && !/\/(?:50x50|100x100|150x150|310x310)\//.test(s))
      .map((s) => s.replace(/\/f\d+\//, '/f800/'));
    // The same photo can appear in several sizes: keep one of each.
    const seen = new Set();
    images = images.filter((s) => {
      const m = s.match(/\/t\/([^/]+)\//), k = m ? m[1] : s;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  return { images: [...new Set(images)].slice(0, 24) };
}

async function image(u, cors) {
  const url = checkUrl(u);
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const type = r.headers.get('Content-Type') || '';
  if (!r.ok || !type.startsWith('image/')) return new Response('not an image', { status: 502, headers: cors });
  return new Response(r.body, { headers: { ...cors, 'Content-Type': type, 'Cache-Control': 'public, max-age=3600' } });
}

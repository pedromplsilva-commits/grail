// Centering checker – link import proxy (Cloudflare Worker)
// GET /listing?url=<eBay or Vinted listing>  ->  { title, images: [url, ...] }
// GET /img?u=<image url>                      ->  the image, with CORS headers
// POST /identify  (body: JPEG of the card front) -> Pokémon card identity, checked against the Pokémon TCG API
// GET  /lookup?name=&number=&set=              -> official card for details the user typed
// POST /vision  {prompt, images:[base64 JPEG]}   -> Claude's JSON answer (used for the AI border check)
//   needs the secret ANTHROPIC_API_KEY; optional POKEMONTCG_API_KEY, MODEL
// Only eBay/Vinted pages and their image CDNs are allowed, so this can't be used as an open proxy.

const PAGE_HOSTS = /^([a-z0-9-]+\.)*(ebay\.(com|co\.uk|de|fr|it|es|nl|be|at|ch|ie|pl|ca|com\.au)|vinted\.[a-z.]+)$/i;
const IMG_HOSTS = /^(i\.ebayimg\.com|images\d*\.vinted\.net)$/i;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' } });
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    const u = new URL(req.url);
    try {
      if (u.pathname === '/listing') {
        let target = new URL(u.searchParams.get('url') || '');
        if (!PAGE_HOSTS.test(target.hostname) && target.hostname !== 'ebay.to') return json({ error: 'Only eBay and Vinted links are supported' }, 400);
        const r = await fetch(target.toString(), {
          redirect: 'follow',
          headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-GB,en;q=0.9' },
        });
        if (!PAGE_HOSTS.test(new URL(r.url || target).hostname)) return json({ error: 'Link redirected somewhere unexpected' }, 400);
        if (!r.ok) return json({ error: `The site answered ${r.status}${r.status === 403 ? ' (blocked the request)' : ''}` }, 502);
        const html = await r.text();
        const host = new URL(r.url || target).hostname;
        const images = /vinted/i.test(host) ? vinted(html) : ebay(html);
        return json({ title: title(html), images });
      }
      if (u.pathname === '/img') {
        const target = new URL(u.searchParams.get('u') || '');
        if (!IMG_HOSTS.test(target.hostname)) return json({ error: 'Image host not allowed' }, 400);
        const r = await fetch(target.toString(), { headers: { 'User-Agent': UA, 'Accept': 'image/jpeg,image/png,image/*' } });
        if (!r.ok) return json({ error: `Image fetch failed (${r.status})` }, 502);
        return new Response(r.body, { headers: { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': 'public, max-age=86400' } });
      }
      if (u.pathname === '/identify' && req.method === 'POST') return json(await identify(req, env));
      if (u.pathname === '/vision' && req.method === 'POST') return json(await vision(await req.json(), env));
      if (u.pathname === '/lookup') { // details typed by the user -> official card
        const card = { name: u.searchParams.get('name'), number: u.searchParams.get('number'), set: u.searchParams.get('set') };
        if (!card.name) return json({ error: 'name is required' }, 400);
        return json((await verify(card, env).catch(() => null)) || { error: 'No matching card found' }, 200);
      }
      return json({ ok: true, usage: ['/listing?url=', '/img?u=', 'POST /identify'] });
    } catch (e) {
      return json({ error: String(e.message || e) }, 500);
    }
  },
};

const unesc = s => s.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/\\u0026/gi, '&').replace(/&amp;/g, '&');
const uniq = a => [...new Set(a)];

function title(html) {
  const m = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) || html.match(/<title>([^<]+)/i);
  return m ? unesc(m[1]).trim().slice(0, 200) : '';
}

// eBay: gallery photos live at i.ebayimg.com/images/g/<id>/s-l<size>.<ext>. Ask for the 1600px version.
function ebay(html) {
  const ids = [];
  // Prefer the item's own structured data and og:image, which exclude "similar items"
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const g of m[1].matchAll(/i\.ebayimg\.com\/images\/g\/([A-Za-z0-9~_-]+)\//g)) ids.push(g[1]);
  }
  const og = html.match(/property=["']og:image["'][^>]+content=["'][^"']*\/images\/g\/([A-Za-z0-9~_-]+)\//i);
  if (og) ids.unshift(og[1]);
  // The image carousel usually comes first in the page, before recommendations
  const cut = html.search(/similar|sponsored|vi-related|merch/i);
  const head = cut > 0 ? html.slice(0, cut) : html;
  for (const g of head.matchAll(/i\.ebayimg\.com\/images\/g\/([A-Za-z0-9~_-]+)\/s-l\d+/g)) ids.push(g[1]);
  for (const g of head.matchAll(/i\.ebayimg\.com\/00\/s\/[^"'\s]*?\/z\/([A-Za-z0-9~_-]+)\//g)) ids.push(g[1]);
  return uniq(ids).slice(0, 24).map(id => `https://i.ebayimg.com/images/g/${id}/s-l1600.jpg`);
}

// Vinted: photo URLs appear in embedded JSON, often escaped. Keep the largest size of each photo.
function vinted(html) {
  const all = [...html.matchAll(/https?:(?:\\?\/){2}images\d*\.vinted\.net[^"'\s<>)]+/g)].map(m => unesc(m[0]));
  const best = new Map();
  const rank = u => /\/f800\//.test(u) ? 3 : /full|\/f\d{3,}\//.test(u) ? 2 : /\/\d{3,4}x\d{3,4}\//.test(u) ? 1 : 0;
  for (const url of all) {
    if (!/\.(jpe?g|png|webp)/i.test(url)) continue;
    const key = url.replace(/\?.*$/, '').replace(/\/(f\d+|\d+x\d+)\//, '/X/');
    const cur = best.get(key);
    if (!cur || rank(url) > rank(cur)) best.set(key, url);
  }
  const og = html.match(/property=["']og:image["'][^>]+content=["']([^"']+)/i);
  const list = [...best.values()];
  if (og) list.unshift(unesc(og[1]));
  return uniq(list).slice(0, 24);
}

// ---------- Pokémon card identification ----------
const ID_PROMPT = `The image is a straightened photo of the FRONT of a trading card. Identify it if it is a Pokémon TCG card.
Read the card name, the collector number printed at the bottom (e.g. "4/102", "TG07/TG30", "SWSH050", "SVP 085"), the set symbol or set code, the rarity symbol, and the language.
Then look closely for STAMPS printed on the card, usually small logos on the artwork (often lower right or lower left of the art) or beside the set symbol:
- "Pokémon Center" stamp: a Poké Ball logo with the words "Pokémon Center" (also city versions such as Pokémon Center Tokyo, Osaka, New York)
- also: Prerelease, Staff, Winner, Pokémon League / Professor Program, 1st Edition, set-logo or event stamps (e.g. Pokémon Day, World Championships)
Only report a stamp you can actually see.
Reply with only this JSON:
{"pokemon":true,"name":"Pikachu","set":"Scarlet & Violet Promos","setCode":"SVP","number":"SVP 027","rarity":"Promo","variant":"Pokémon Center stamp","stamps":["Pokémon Center"],"language":"English","year":2023,"confidence":"high","read":"name, SVP 027 and Pokémon Center stamp on art legible","rotate":0}
Rules: "stamps" is [] when there is none. If there is a stamp, mention it first in "variant". "confidence" is "high" only if you could read the collector number; "medium" if you inferred the set from artwork or symbol; "low" otherwise. Use null for anything you cannot tell. "rotate" is how many degrees clockwise the image must be turned so the card reads upright (name at the top): 0 if it already does, otherwise 90, 180 or 270. If it is not a Pokémon card, reply {"pokemon":false}.`;

async function identify(req, env) {
  if (!env.ANTHROPIC_API_KEY) return { error: 'ANTHROPIC_API_KEY is not set on the worker' };
  const buf = await req.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > 5e6) return { error: 'Send a JPEG under 5 MB' };
  let b64 = '', bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) b64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  b64 = btoa(b64);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: env.MODEL || 'claude-sonnet-5-5', max_tokens: 400,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
        { type: 'text', text: ID_PROMPT },
      ] }],
    }),
  });
  const j = await r.json();
  if (!r.ok) return { error: (j.error && j.error.message) || `Claude API ${r.status}` };
  const text = (j.content || []).map(c => c.text || '').join('');
  let card; try { card = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) } catch (e) { return { error: 'Could not read the card' } }
  if (card.pokemon && card.name) card.match = await verify(card, env).catch(() => null);
  return card;
}

// Look the card up in the Pokémon TCG API (pokemontcg.io) by name + collector number; prefer the set whose printed total matches.
async function verify(card, env) {
  const name = String(card.name).replace(/["\\]/g, '').trim(), [num, total] = String(card.number || '').split('/');
  const q = [`name:"${name}"`, num ? `number:${num.replace(/[^A-Za-z0-9]/g, '')}` : ''].filter(Boolean).join(' ');
  const r = await fetch('https://api.pokemontcg.io/v2/cards?pageSize=20&select=id,name,number,rarity,set,images,tcgplayer&q=' + encodeURIComponent(q),
    { headers: env.POKEMONTCG_API_KEY ? { 'X-Api-Key': env.POKEMONTCG_API_KEY } : {} });
  if (!r.ok) return null;
  const { data = [] } = await r.json();
  const best = data.find(c => total && String(c.set.printedTotal) === total.replace(/\D/g, '')) ||
    data.find(c => card.set && c.set.name.toLowerCase() === String(card.set).toLowerCase()) || (data.length === 1 ? data[0] : null);
  if (!best) return null;
  const p = best.tcgplayer && best.tcgplayer.prices ? Object.values(best.tcgplayer.prices)[0] : null;
  return { id: best.id, name: best.name, number: `${best.number}/${best.set.printedTotal}`, set: best.set.name, series: best.set.series, rarity: best.rarity,
    image: best.images && best.images.large, tcgplayer: best.tcgplayer && best.tcgplayer.url, price: p && p.market ? p.market.toFixed(2) : null, candidates: data.length };
}

// ---------- generic vision question (AI border check) ----------
async function vision(body, env) {
  if (!env.ANTHROPIC_API_KEY) return { error: 'ANTHROPIC_API_KEY is not set on the worker' };
  const imgs = (body && Array.isArray(body.images) ? body.images : []).slice(0, 4).filter(b => typeof b === 'string' && b.length < 7e6);
  if (!imgs.length || typeof body.prompt !== 'string' || body.prompt.length > 8000) return { error: 'Send a prompt and 1-4 images' };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env.MODEL || 'claude-sonnet-5-5', max_tokens: 400, messages: [{ role: 'user', content: [
      ...imgs.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: body.prompt }] }] }),
  });
  const j = await r.json();
  if (!r.ok) return { error: (j.error && j.error.message) || `Claude API ${r.status}` };
  const t = (j.content || []).map(c => c.text || '').join('');
  try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)) } catch (e) { return { error: 'Unreadable answer' } }
}

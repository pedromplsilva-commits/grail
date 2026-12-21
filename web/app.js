/**
 * The feed screen.
 *
 * Plain modules on the same origin as the API — no bundler, no install step, nothing to keep in
 * sync with a build. That matches the rest of the project, and it means this file is the thing
 * that runs, not the input to the thing that runs.
 *
 * **NEW and BACK IN STOCK are not in the snapshot.** They are the two loudest states on the
 * screen and neither one exists in `/api/feed`, because neither is a property of a product — both
 * are properties of a *change*. `/api/feed` says what is true now; `/api/events` says what just
 * happened. The card needs both, so the join happens here, by `key`.
 */

/**
 * How long a change stays loud.
 *
 * [ASSUMPTION] Neither DESIGN.md nor EXPERIENCE.md sets this. 24h is chosen because the alert is
 * what brings someone in and the feed is what they scroll afterwards; a badge that outlives the
 * day it describes turns "New" into decoration. Logged as an assumption, not a decision.
 */
const LOUD_WINDOW_MS = 24 * 60 * 60 * 1000;

const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

const el = (id) => document.getElementById(id);

/** "14 min", "3 h", "2 d" — the unit a person would use out loud at that distance. */
function since(iso, now) {
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (mins < 60) return `${mins} min`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h`;
  return `${Math.round(mins / 1440)} d`;
}

/**
 * The event keys that belong to a product.
 *
 * Events are keyed `retailer:sku`, because a change happens to one shop's listing. A product's own
 * key is a different shape entirely (`printRun:setId:format`) and may cover several listings, so
 * every lookup into the event log goes through here rather than reaching for `item.key`.
 */
const offerKeys = (item) => item.offers.map((o) => `${o.retailer}:${o.sku}`);

/**
 * The most recent event across a product's listings, and only that one.
 *
 * Deliberately not "the most recent restock": a sold-out after a restock has to cancel the BACK IN
 * STOCK badge, and it only does that if a later event of any kind wins. Same reason a delisting
 * silently drops the badge — the newest event is the only one that still describes the product.
 *
 * Across a merged product the newest event wins regardless of which shop it came from. One shop
 * restocking is the product being back, whatever the others are doing.
 */
function loudState(keys, latest, now) {
  let event;
  for (const key of keys) {
    const candidate = latest.get(key);
    if (candidate && (!event || candidate.at > event.at)) event = candidate;
  }
  if (!event) return null;
  if (now - Date.parse(event.at) > LOUD_WINDOW_MS) return null;
  if (event.kind === 'new-listing') return { kind: 'new', at: event.at };
  if (event.kind === 'restock') return { kind: 'back', at: event.at };
  return null;
}

function statusLine(item, loud, now) {
  if (loud?.kind === 'new') return '<span class="pill-new">New</span>';
  if (loud?.kind === 'back') {
    return `<span class="back-note"><span class="rot">&#8634;</span>Back ${since(loud.at, now)} ago</span>`;
  }
  if (item.stock === 'in-stock') return '<span class="ok-note"><span class="dot"></span>In stock</span>';
  return '<span class="pill-gone">Out of stock</span>';
}

const escape = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* ===================== who this browser is, and writing ===================== */

/**
 * The same 128 random bits the app keeps, kept here in `localStorage`.
 *
 * **Not an account and not a person.** It exists because a watch list has to belong to someone, and
 * the cheapest someone that is not a login is a random number. The server stores watch lists
 * against it and nothing else. Mirrors `mobile/src/device.ts` down to the shape, because the two
 * talk to the same route and the server validates it.
 *
 * `localStorage` rather than a cookie: a cookie would ride along on every request for every image
 * and every static file, which is both wasteful and a wider surface than one header on four routes.
 */
const DEVICE_KEY = 'ptw.device-id';
const DEVICE_SHAPE = /^[0-9a-f]{32}$/;

function deviceId() {
  const stored = localStorage.getItem(DEVICE_KEY);
  // A stored value that no longer fits the shape is replaced rather than sent: the server would
  // reject it, and the user would see a watch button that silently never works.
  if (stored !== null && DEVICE_SHAPE.test(stored)) return stored;
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(DEVICE_KEY, id);
  return id;
}

/**
 * The only way this file writes anything.
 *
 * The id travels in `x-device-id`, never in the URL — the server logs every URL it answers, and an
 * id that identifies one browser does not belong in a log. Same rule as `mobile/src/api.ts`.
 */
async function write(method, path, body) {
  const response = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', 'x-device-id': deviceId() },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    // The server's own words. Every 400 it returns names the field it needed, which is more useful
    // on screen than "request failed".
    const reason = (await response.json().catch(() => ({}))).error;
    throw new Error(reason ?? `${path} responded ${response.status}`);
  }
  return response.json();
}

const RETAILERS = { continente: 'Continente', toysrus: 'Toys R Us' };
const retailerName = (id) => RETAILERS[id] ?? id;

/**
 * How many shops, never which (operator decision 2026-10-06).
 *
 * The card used to name the retailer when only one had it. It no longer does: the feed answers
 * *what exists and can I get it*, and a shop name there is either noise or — once a second retailer
 * lands — a recommendation, which is a thing this app does not make. The names live on the product
 * page, next to the prices, where choosing between them is actually informed.
 *
 * In stock, the count is the shops you can **buy from right now**, not the shops that carry it: a
 * product listed by three and held by one is "In 1 shop", and saying "3" there would be a lie at
 * the only moment the number matters. Out of stock, every offer is out by definition, so the count
 * is how many carry it and the status line above says the rest.
 */
function shopCount(item) {
  const buyable = item.offers.filter((o) => o.stock === 'in-stock').length;
  const n = buyable > 0 ? buyable : item.offers.length;
  return `${buyable > 0 ? 'In' : 'At'} ${n} ${n === 1 ? 'shop' : 'shops'}`;
}

/**
 * One card. **A card is a product, not a listing.**
 *
 * It used to be an `<a href={buyUrl}>` straight to the shop. A product that merges two shops has
 * no single page to open, and picking a default would be picking where the user spends their
 * money — so the card is now a button into the product page, and the outbound links live on the
 * retailer rows there, where the choice is actually informed.
 *
 * Nothing here fetches, prefetches or redirects through a `buyUrl`: the retailers we read are
 * small shops that never agreed to carry our traffic.
 *
 * The accessible name puts the state first ("New. …"), because that is the word that decides
 * whether the rest of the card is worth hearing.
 */
function card(item, loud, now) {
  const state = loud?.kind === 'new' ? 'is-new' : loud?.kind === 'back' ? 'is-back' : item.stock === 'in-stock' ? 'is-ok' : 'is-gone';
  const buyable = item.stock === 'in-stock';
  const price = item.priceEur === undefined ? null : euro.format(item.priceEur);

  const spoken = [
    loud?.kind === 'new' ? 'New.' : loud?.kind === 'back' ? `Back in stock ${since(loud.at, now)} ago.` : '',
    `${item.title}.`,
    price ? `${item.offers.length > 1 ? 'From ' : ''}${price}.` : '',
    `${shopCount(item)}.`,
    buyable ? 'In stock.' : 'Out of stock.',
  ]
    .filter(Boolean)
    .join(' ');

  const art = item.imageUrl
    ? `<img src="${escape(item.imageUrl)}" alt="" loading="lazy">`
    : '<span class="fallback">No image</span>';

  return `
    <button class="card ${state}" type="button" data-product="${escape(item.key)}"
            aria-label="${escape(spoken)}">
      ${loud?.kind === 'back' ? '<div class="ribbon"><span class="rot">&#8634;</span>Back in stock</div>' : ''}
      <div class="well">${art}</div>
      <div class="statusline">${statusLine(item, loud, now)}</div>
      <div class="title">${escape(item.title)}</div>
      ${/* The retailer dot went with the retailer name: a status dot beside a count was encoding
            nothing. Availability is the status line above; this row is the count alone. */ ''}
      <div class="tagrow"><span class="rtag">${escape(shopCount(item))}</span></div>
      <div class="buyrow">
        <span class="pricebox">
          ${price ? `<span class="price">${escape(price)}</span>` : '<span class="price">&mdash;</span>'}
          ${/* "from" only when more than one price sits behind it: on a single-shop product it
                would imply a cheaper one exists, which is the opposite of what the card knows. */ ''}
          ${item.offers.length > 1 && price ? '<span class="from">from</span>' : ''}
        </span>
        <span class="chev-go" aria-hidden="true">&#8250;</span>
      </div>
    </button>`;
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function header(section) {
  const unmatched = section.kind === 'unmatched';
  const count = section.items.filter((i) => i.stock === 'in-stock').length;
  const meta = [section.seriesName, section.releaseDate ? DATE.format(new Date(section.releaseDate)) : null]
    .filter(Boolean)
    .join(' &middot; ');

  return `
    <div class="chead">
      <div class="csym${unmatched ? ' none' : ''}">${unmatched ? 'NO<br>SYM' : 'SET<br>SYM'}</div>
      <div class="cinfo">
        ${/* Japanese sets lead with the Latin name and keep their own script alongside, smaller.
              Dropping the Japanese would make the section unmatchable against the packaging a buyer
              is holding; leading with it leaves a reader who cannot read カタカナ with nothing. */ ''}
        <div class="cname">${escape(section.latinName ?? section.label)}${
          section.latinName ? `<span class="cja">${escape(section.label)}</span>` : ''
        }</div>
        ${meta ? `<div class="cmeta">${meta}</div>` : ''}
        ${/* The English set this one became. A weaker claim than the name above and drawn as one:
              lower case, muted, behind a `≈`. The mapping is many-to-one and lossy, so it orients
              someone who follows the English releases and never identifies the box. */ ''}
        ${section.englishName ? `<div class="cen">&asymp; ${escape(section.englishName)}</div>` : ''}
      </div>
      ${
        unmatched
          ? `<div class="ccount warn">${section.items.length} items</div>`
          : `<div class="ccount">${count} in stock</div>`
      }
    </div>`;
}

let feed = null;
let events = [];
let collections = [];
let inStockOnly = false;
/** `null` is "All collections" — a section id, a series id, or `japanese` / `unmatched`. */
let collection = null;
let collectionLabel = 'All collections';

/**
 * Filtering happens here, not over the network.
 *
 * `/api/feed?collection=` exists and does the same thing, but the whole feed is already in memory
 * and a filter that costs a round trip is a filter people stop using. The server-side parameter is
 * what a native client would reach for; this is the same predicate, applied locally.
 */
const inCollection = (s) => collection === null || s.id === collection || s.seriesId === collection;

function render() {
  const now = Date.now();
  const latest = new Map();
  for (const e of events) if (!latest.has(e.key)) latest.set(e.key, e); // newest first from the API

  const sections = feed.sections
    .filter(inCollection)
    .map((s) => ({ ...s, items: inStockOnly ? s.items.filter((i) => i.stock === 'in-stock') : s.items }))
    .filter((s) => s.items.length > 0);

  const products = feed.sections.reduce((n, s) => n + s.items.length, 0);
  el('sub').textContent = `${products} products · ${feed.sections.length} collections · ${since(feed.takenAt, now)} ago`;

  el('feed').innerHTML =
    sections.length === 0
      ? '<p class="empty">Nothing in stock right now.<br>The watcher checks every ten minutes.</p>'
      : sections
          .map(
            (s) =>
              header(s) +
              `<div class="grid">${s.items.map((i) => card(i, loudState(offerKeys(i), latest, now), now)).join('')}</div>`
          )
          .join('');
  el('feed').setAttribute('aria-busy', 'false');
  el('collchip').textContent = collectionLabel;
}

el('instock').addEventListener('click', (e) => {
  inStockOnly = !inStockOnly;
  e.currentTarget.classList.toggle('ghost', !inStockOnly);
  e.currentTarget.classList.toggle('on', inStockOnly);
  e.currentTarget.setAttribute('aria-pressed', String(inStockOnly));
  render();
});

/* ======================== collections sheet ======================== */

const SET_DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function sheetHead(title, sub, back) {
  return `
    ${back ? '<button class="backb" type="button" data-back aria-label="Back to series">&#8249;</button>' : ''}
    <div class="stitle">${escape(title)}<div class="ssub">${escape(sub)}</div></div>
    <button class="closeb" type="button" data-close aria-label="Close">&#10005;</button>`;
}

/**
 * Level 1: the series that hold something, plus Japanese and Unmatched as peers.
 *
 * This list used to carry all 21 English series whether or not they held stock, on the reasoning
 * that an empty row reads as "nothing in stock" rather than "does not exist". The operator
 * reversed that (2026-10-06): a filter row that leads to an empty screen is a dead end dressed as
 * a choice. `/api/collections` now only returns rows with product behind them, so the greyed-out
 * empty state here has no cases left to cover.
 */
function level1() {
  const series = collections.filter((c) => c.kind === 'series');
  const products = collections.reduce((n, c) => n + c.count, 0);

  el('sheetbar').innerHTML = sheetHead('Collections', `${series.length} series · ${products} products`, false);
  el('slist').innerHTML = `
    <button class="allrow" type="button" data-pick="" data-label="All collections">
      <span style="flex:1">
        <span class="an" style="display:block">All collections</span>
        <span class="ad" style="display:block">Everything, including unmatched products</span>
      </span>
      ${collection === null ? '<span class="tick">&#10003;</span>' : ''}
    </button>
    <div class="seclabel"><span class="sl">Or pick a collection</span><span class="sr">${collections.length}</span></div>
    <div class="secwhy">A flat list of every set cannot be scanned on a phone.
      <b>Series first, sets second</b> — pick one to drill in.</div>
    ${collections
      .map((c) => {
        const drills = c.sets.length > 1;
        return `
      <button class="srow${collection === c.id ? ' sel' : ''}" type="button"
              data-${drills ? 'drill' : 'pick'}="${escape(c.id)}" data-label="${escape(c.label)}">
        <span class="scode">${escape(c.id)}</span>
        <span class="sname">
          <span class="n" style="display:block">${escape(c.label)}</span>
          ${c.sets.length > 0 ? `<span class="t" style="display:block">${c.sets.length} set${c.sets.length === 1 ? '' : 's'} in stock</span>` : ''}
        </span>
        <span class="scount">${c.count}<span>${c.count === 1 ? 'item' : 'items'}</span></span>
        <span class="chev">${drills ? '&#8250;' : ''}</span>
      </button>`;
      })
      .join('')}`;
}

/** Level 2: the sets inside one collection that currently hold product. */
function level2(row) {
  el('sheetbar').innerHTML = sheetHead(row.label, `${row.sets.length} sets with stock`, true);
  el('slist').innerHTML = `
    <button class="allrow" type="button" data-pick="${escape(row.id)}" data-label="${escape(row.label)}">
      <span style="flex:1">
        <span class="an" style="display:block">All of ${escape(row.label)}</span>
        <span class="ad" style="display:block">${row.count} items across ${row.sets.length} sets</span>
      </span>
      ${collection === row.id ? '<span class="tick">&#10003;</span>' : ''}
    </button>
    <div class="seclabel"><span class="sl">Or one set</span><span class="sr">${row.sets.length}</span></div>
    ${row.sets
      .map(
        (s) => `
      <button class="setrow${collection === s.id ? ' sel' : ''}" type="button" data-pick="${escape(s.id)}" data-label="${escape(s.label)}">
        <span class="setsym">SET<br>SYM</span>
        <span class="setinfo">
          <span class="n" style="display:block">${escape(s.label)}</span>
          <span class="d" style="display:block">${s.releaseDate ? SET_DATE.format(new Date(s.releaseDate)) : 'Undated'}</span>
        </span>
        <span class="scount">${s.count}<span>${s.count === 1 ? 'item' : 'items'}</span></span>
      </button>`
      )
      .join('')}`;
}

function openSheet(label, level) {
  el('sheet').hidden = false;
  el('scrim').hidden = false;
  el('sheet').setAttribute('aria-label', label);
  level();
}

function closeSheet() {
  el('sheet').hidden = true;
  el('scrim').hidden = true;
}

el('collchip').addEventListener('click', () => openSheet('Collections', level1));
el('scrim').addEventListener('click', closeSheet);
// Escape is the one exit every dialog owes you, and it costs a line.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el('sheet').hidden) closeSheet();
});

el('sheet').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;

  if (button.dataset['close'] !== undefined) return closeSheet();
  if (button.dataset['back'] !== undefined) return level1();

  const drill = button.dataset['drill'];
  if (drill !== undefined) return level2(collections.find((c) => c.id === drill));

  const pick = button.dataset['pick'];
  if (pick === undefined) return;
  collection = pick === '' ? null : pick;
  collectionLabel = button.dataset['label'];
  closeSheet();
  render();
  window.scrollTo({ top: 0 });
});

/* ========================== product page =========================== */
/*
 * The screen the card now opens, and the only place in the app that leaves it.
 *
 * A product holds every shop that has it, so the question this page answers is *where*, not
 * *whether* — the retailer list is the point, and every price is visible before any of them is
 * tapped. Each row is a plain `<a href>` to that shop's own page: a human tap, in a new tab, with
 * nothing fetched, prefetched or redirected through us on the way.
 *
 * The rows stay anchors rather than buttons on purpose: nothing scripted sits in the outbound
 * path, so middle-click, long-press and "open in new tab" all keep working.
 */
function offerRow(offer, title) {
  const gone = offer.stock !== 'in-stock';
  const shop = retailerName(offer.retailer);
  const price = offer.priceEur === undefined ? 'Not listed' : euro.format(offer.priceEur);
  const state = gone ? (offer.stock === 'unknown' ? 'Stock unknown' : 'Out of stock') : 'In stock';
  const spoken = gone
    ? `${shop}, out of stock. ${price}.`
    : `Buy at ${shop} for ${price}. Opens the retailer's website.`;

  // The shop's own words, but only when they differ from the canonical title — repeating it would
  // be the row saying the same thing twice in two fonts.
  const own = offer.title === title ? '' : `<span class="od">${escape(offer.title)}</span>`;

  const inner = `
    <span class="omain">
      <span class="oshop">${escape(shop)}</span>
      <span class="ostate">${state}</span>
      ${own}
    </span>
    <span class="oend">
      <span class="oprice">${escape(price)}</span>
      ${gone ? '' : '<span class="oglyph" aria-hidden="true">&#8599;</span>'}
    </span>`;

  return gone
    ? `<div class="orow is-gone" aria-label="${escape(spoken)}">${inner}</div>`
    : `<a class="orow" href="${escape(offer.buyUrl)}" target="_blank" rel="noopener noreferrer"
          aria-label="${escape(spoken)}">${inner}</a>`;
}

const metaRow = (label, value) =>
  `<div class="mrow"><span class="ml">${escape(label)}</span><span class="mv">${escape(value)}</span></div>`;

/* ============================== watching ============================== */

/** What this browser asked to hear about, by product key. Empty until the bootstrap fetch lands. */
let watches = new Map();

/**
 * The watch controls.
 *
 * The two kinds are a *containment*, not a pair: `updates` already includes the restock, so the
 * second control is not an extra thing to also want — it is the smaller question, *only* tell me
 * when it exists. That is why they are two targets rather than two checkboxes, why only one can be
 * on, and why the quiet one is only drawn when the product is gone: offered on something you can
 * buy right now it would be asking about a state that is not happening.
 *
 * Nothing here is silent. Since watching became the filter on alerts, these buttons are the only
 * way anything ever reaches you, so the labels say what will arrive rather than naming a feature.
 */
function watchPill(kind, on, label, hint) {
  return `<button class="wpill${on ? ' on' : ''}" type="button" data-watch="${kind}"
            aria-pressed="${on}" aria-label="${escape(hint)}">${escape(label)}</button>`;
}

function watchControls(item) {
  const kind = watches.get(item.key) ?? null;
  const gone = item.stock !== 'in-stock';
  return `
    <div class="wrow">
      ${watchPill(
        'updates',
        kind === 'updates',
        kind === 'updates' ? 'Watching' : 'Watch',
        kind === 'updates'
          ? 'Watching. New shops and price changes will be sent. Press again to stop.'
          : 'Watch. Get told when a new shop lists it or the price moves.'
      )}
      ${
        gone
          ? watchPill(
              'restock',
              kind === 'restock',
              kind === 'restock' ? 'Will tell you' : 'Notify when available',
              kind === 'restock'
                ? 'You will be told when it is back in stock. Press again to stop.'
                : 'Notify when available. One message, the first time any shop has it.'
            )
          : ''
      }
    </div>`;
}

/**
 * Applied here first, sent after.
 *
 * The round trip is short but it is not instant, and a toggle that waits for the network reads as
 * a button that did not work. The server is the record; if it refuses, the reload below puts the
 * screen back to what is actually stored rather than leaving a lie on screen.
 */
async function toggleWatch(item, kind) {
  const current = watches.get(item.key) ?? null;
  if (current === kind) watches.delete(item.key);
  else watches.set(item.key, kind);
  repaintWatch(item);

  try {
    if (current === kind) await write('DELETE', `/api/watches/${encodeURIComponent(item.key)}`);
    else await write('PUT', `/api/watches/${encodeURIComponent(item.key)}`, { kind });
  } catch {
    await loadWatches();
    repaintWatch(item);
  }
}

function repaintWatch(item) {
  const host = el('pwatch');
  if (host) host.innerHTML = watchControls(item);
}

async function loadWatches() {
  try {
    const response = await fetch('/api/watches', { headers: { 'x-device-id': deviceId() } });
    if (!response.ok) throw new Error(String(response.status));
    const body = await response.json();
    watches = new Map(body.watches.map((w) => [w.key, w.kind]));
  } catch {
    // A watch list that will not load is not a reason to lose the feed. The buttons draw as off,
    // and pressing one writes the truth anyway.
    watches = new Map();
  }
}

/* ============================ the match module ============================ */

/**
 * Asking the person looking at the box what is in it.
 *
 * Nothing in the matching ladder can file these products: the shop's title names no set we know,
 * and the only reliable reader of what is actually inside is someone holding it or looking at the
 * picture. So the page asks, and the answer applies to everybody — the next crawl files the
 * product for every reader, not just this browser. That is only safe because the record is per
 * listing and last-write-wins: a wrong answer is one tap from being corrected, unlike an alias,
 * which is permanent and catches every title containing a fragment.
 *
 * Several sets, because the products that end up here are disproportionately the ones that carry
 * packs from more than one — that is exactly why their titles name no single set.
 */
const matchState = { key: null, sets: null, picked: [], saving: false, error: null };

const OPTION_CAP = 12;

function matchOptions() {
  const query = (el('msearch')?.value ?? '').trim().toLowerCase();
  const all = matchState.sets ?? [];
  const hits = query
    ? all.filter(
        (s) =>
          s.name.toLowerCase().includes(query) ||
          s.id.toLowerCase().includes(query) ||
          (s.latinName?.toLowerCase().includes(query) ?? false)
      )
    : all;
  // Capped rather than scrolled: this sits inside the page's own scroll, and a second scrolling
  // region inside it is a trap on a touch screen. Search is how you reach the rest.
  return hits.slice(0, OPTION_CAP);
}

function paintMatch() {
  const chips = el('mchips');
  const options = el('mopts');
  if (!chips || !options) return;

  const byId = new Map((matchState.sets ?? []).map((s) => [s.id, s]));
  chips.innerHTML = matchState.picked
    .map((id) => {
      const set = byId.get(id);
      return `<button class="mchip" type="button" data-unpick="${escape(id)}"
                aria-label="Remove ${escape(set?.latinName ?? set?.name ?? id)}">
                ${escape(set?.latinName ?? set?.name ?? id)}<span aria-hidden="true">&#10005;</span>
              </button>`;
    })
    .join('');

  const hits = matchOptions();
  options.innerHTML =
    hits.length === 0
      ? '<div class="mnone">No set by that name.</div>'
      : hits
          .map((s) => {
            const on = matchState.picked.includes(s.id);
            const meta = [s.seriesName, s.releaseDate ? s.releaseDate.slice(0, 4) : null]
              .filter(Boolean)
              .join(' &middot; ');
            return `
            <button class="mopt${on ? ' on' : ''}" type="button" data-pickset="${escape(s.id)}"
                    aria-pressed="${on}">
              <span class="moname">${escape(s.latinName ?? s.name)}${
                s.latinName ? `<span class="moja">${escape(s.name)}</span>` : ''
              }</span>
              ${meta ? `<span class="mometa">${meta}</span>` : ''}
              <span class="motick" aria-hidden="true">${on ? '&#10003;' : '+'}</span>
            </button>`;
          })
          .join('');

  el('merr').textContent = matchState.error ?? '';
  const save = el('msave');
  const n = matchState.picked.length;
  save.disabled = n === 0 || matchState.saving;
  save.textContent = matchState.saving
    ? 'Filing…'
    : n > 1
      ? `File under ${n} sets`
      : 'File this product';
}

function matchModule() {
  return `
    <div class="match" id="match">
      <div class="mtitle">Do you know what&rsquo;s in this?</div>
      <div class="mbody">Nothing in the shop&rsquo;s title names a set, so we couldn&rsquo;t file it.
        If you know the box, say which set it holds &mdash; or every set, if it mixes packs. Your
        answer files it for everyone.</div>
      <div class="mchips" id="mchips"></div>
      <input class="msearch" id="msearch" type="search" autocomplete="off"
             placeholder="Search sets" aria-label="Search sets">
      <div class="mopts" id="mopts"></div>
      <div class="merr" id="merr" role="alert"></div>
      <button class="msave" id="msave" type="button" disabled>File this product</button>
    </div>`;
}

/** Loads the sets for this product's print run. Never the other one: the same id names a different
 *  set in each index, so an English id written against a Japanese box files it under a stranger. */
async function openMatch(item) {
  matchState.key = item.key;
  matchState.picked = [];
  matchState.saving = false;
  matchState.error = null;
  matchState.sets = null;
  paintMatch();
  try {
    const body = await fetch(`/api/sets?printRun=${encodeURIComponent(item.printRun)}`).then((r) => r.json());
    if (matchState.key !== item.key) return; // the user moved on while this was in flight
    matchState.sets = body.sets;
  } catch {
    matchState.sets = [];
  }
  paintMatch();
}

/**
 * Filing a product renames it.
 *
 * An unmatched product is keyed by the listing; once filed its key becomes `printRun:set:format`,
 * so the URL in the address bar names something that is about to stop existing. The server hands
 * back the new key for exactly this reason, and the feed is re-read because every other screen is
 * holding the old one too.
 */
async function saveMatch(item) {
  if (matchState.picked.length === 0 || matchState.saving) return;
  matchState.saving = true;
  matchState.error = null;
  paintMatch();

  try {
    const { key } = await write('POST', `/api/matches/${encodeURIComponent(item.key)}`, {
      setIds: matchState.picked,
    });
    feed = await fetch('/api/feed').then((r) => r.json());
    render();
    history.replaceState(history.state, '', productHash(key));
    route();
  } catch (cause) {
    matchState.saving = false;
    matchState.error = cause.message ?? 'Could not save that';
    paintMatch();
  }
}

/** The collection the product was filed under — the page bar's whole content. */
const sectionOf = (key) => feed.sections.find((s) => s.items.some((i) => i.key === key));

function productPage(item, loud, now) {
  const gone = item.stock !== 'in-stock';
  const art = item.imageUrl
    ? `<img src="${escape(item.imageUrl)}" alt="" loading="lazy">`
    : '<span class="fallback">No image</span>';

  const section = sectionOf(item.key);
  // Same treatment as the feed header, so the two names agree across the tap.
  el('pbartitle').innerHTML = section
    ? `${escape(section.latinName ?? section.label)}${
        section.latinName ? `<span class="pja">${escape(section.label)}</span>` : ''
      }`
    : 'Product';
  el('pbody').innerHTML = `
    <div class="phero">${art}</div>
    <div class="pstatus">${statusLine(item, loud, now)}
      <span class="pfresh">&middot; checked ${escape(since(feed.takenAt, now))} ago</span></div>
    <h1 class="pname">${escape(item.title)}</h1>
    <div class="psub">${escape(section?.latinName ?? item.setName ?? 'Not matched yet')} &middot; ${escape(shopCount(item))}</div>
    ${/* This used to promise an alert outright. It no longer can, and saying so would be the one lie
          on the page: alerts follow the watch button and nothing else. It sits here rather than
          after the offer list so that its closing sentence runs straight into the control that
          makes it true — same order as the mobile screen. */ ''}
    ${
      gone
        ? `<div class="pgone"><b>Nobody has this right now.</b>
             It stays here while the sell-out is recent. Ask to be told and we&rsquo;ll ping you the
             moment any shop lists it again.</div>`
        : ''
    }
    ${/* Above the shops, not below them: it is the one control on this page that does not send the
          reader somewhere else, and under a list of outbound links it would never be found. */ ''}
    <div class="pwatch" id="pwatch">${watchControls(item)}</div>
    ${/* Said once, next to the buttons that are now the only way anything arrives. Without it the
          silence of a product you did not watch looks like the watcher being broken. */ ''}
    <div class="pwatchnote">We only send alerts for products you&rsquo;ve asked about. Nothing else
      will reach you.</div>

    <div class="seclabel">
      <span class="sl">Where to buy</span>
      <span class="sr">${item.offers.length} ${item.offers.length === 1 ? 'shop' : 'shops'}</span>
    </div>
    <div class="olist">${item.offers.map((o) => offerRow(o, item.title)).join('')}</div>

    ${
      item.uncertain
        ? `<div class="pnote">These listings were matched by name, and
             &ldquo;${escape(item.formatLabel ?? '')}&rdquo; can mean more than one thing. Check the
             shop&rsquo;s own title on each row before you buy.</div>`
        : ''
    }
    ${item.setId === null ? matchModule() : ''}

    <div class="seclabel"><span class="sl">Details</span></div>
    ${metaRow(
      'Set',
      section?.latinName ? `${section.latinName}  ${section.label}` : (item.setName ?? 'Not matched yet')
    )}
    ${/* The `≈` is the row's whole point and is never dropped: it names the English set this one
          *became*, a different product on a different shelf. The label hedges in words too — a
          glyph alone is easy to skim past, and this mapping is lossy enough that skimming past it
          would mislead. */ ''}
    ${section?.englishName ? metaRow('Roughly, in English', `≈ ${section.englishName}`) : ''}
    ${metaRow('Series', item.seriesName ?? '—')}
    ${metaRow('Print run', item.printRun === 'JA' ? 'Japanese' : 'English')}
    ${metaRow('Format', item.formatLabel ?? 'Not identified')}`;
}

/*
 * Routing, such as it is.
 *
 * The product page gets a real history entry so the browser Back button and a phone's back gesture
 * both return to the feed, which is the thing a drawer could never give us. The key rides in the
 * hash rather than the path because the static server has no SPA fallback — `/product/EN:me05:etb`
 * would 404 on reload, and a URL that only works if you never refresh is not a URL.
 */
const HASH = /^#\/product\/(.+)$/;
const productHash = (key) => `#/product/${encodeURIComponent(key)}`;

function showProduct(key) {
  const item = feed.sections.flatMap((s) => s.items).find((i) => i.key === key);
  if (!item) return showFeed();

  const now = Date.now();
  const latest = new Map();
  for (const ev of events) if (!latest.has(ev.key)) latest.set(ev.key, ev);
  productPage(item, loudState(offerKeys(item), latest, now), now);
  // After the markup exists, never before: the module paints into elements it just wrote.
  if (item.setId === null) void openMatch(item);

  closeSheet();
  el('home').hidden = true;
  el('page').hidden = false;
  window.scrollTo({ top: 0 });
}

function showFeed() {
  el('page').hidden = true;
  el('home').hidden = false;
}

/** Renders whichever destination the current URL names. The one place that reads the hash. */
function route() {
  const key = HASH.exec(location.hash)?.[1];
  if (key === undefined) return showFeed();
  showProduct(decodeURIComponent(key));
}

el('feed').addEventListener('click', (e) => {
  const key = e.target.closest('button[data-product]')?.dataset['product'];
  if (key === undefined) return;
  // Push, then route — so Back lands on the feed rather than leaving the site. The marker is how
  // `goBack` later tells "I came from the feed" from "I was opened at this URL".
  history.pushState({ pushed: true }, '', productHash(key));
  route();
});

/**
 * Back, for both arrivals.
 *
 * Unwinding the entry is right when we pushed it — it keeps the forward button and the entry count
 * honest. But a reload or a shared link lands here with no feed behind it, and `history.back()`
 * would then walk the user off the site entirely. Same reasoning as `router.canGoBack()` in the
 * mobile screen, and the same fallback: go to the feed.
 */
function goBack() {
  if (history.state?.pushed) return history.back();
  history.replaceState(null, '', location.pathname + location.search);
  route();
}

/**
 * Everything interactive on the product page, delegated.
 *
 * The body is re-rendered wholesale on every route, so listeners bound to its children would be
 * thrown away each time. One listener on the container outlives all of it.
 */
el('pbody').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const key = HASH.exec(location.hash)?.[1];
  const item = feed.sections.flatMap((s) => s.items).find((i) => i.key === decodeURIComponent(key ?? ''));
  if (!item) return;

  const kind = button.dataset['watch'];
  if (kind !== undefined) return void toggleWatch(item, kind);

  const unpick = button.dataset['unpick'];
  if (unpick !== undefined) {
    matchState.picked = matchState.picked.filter((id) => id !== unpick);
    return paintMatch();
  }

  const pickset = button.dataset['pickset'];
  if (pickset !== undefined) {
    matchState.picked = matchState.picked.includes(pickset)
      ? matchState.picked.filter((id) => id !== pickset)
      : [...matchState.picked, pickset];
    return paintMatch();
  }

  if (button.id === 'msave') return void saveMatch(item);
});

// Repainting the list leaves the input itself untouched, so the caret and focus survive typing.
el('pbody').addEventListener('input', (e) => {
  if (e.target.id === 'msearch') paintMatch();
});

el('pback').addEventListener('click', goBack);
window.addEventListener('popstate', route);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el('page').hidden) goBack();
});

const [feedRes, eventsRes, collectionsRes] = await Promise.all([
  fetch('/api/feed').then((r) => r.json()),
  fetch('/api/events?limit=500').then((r) => r.json()),
  fetch('/api/collections').then((r) => r.json()),
  // Joins the same wave rather than waiting for a product page to be opened: the button would
  // otherwise draw as "Watch" for a moment on something already being watched, which is the one
  // wrong thing it can say.
  loadWatches(),
]);
feed = feedRes;
events = eventsRes.events;
collections = collectionsRes.collections;
// The chip stays disabled until this line: tapped earlier it would open a sheet with nothing in
// it, and over Wi-Fi that window is long enough to hit.
el('collchip').disabled = false;
render();
// Last, and only now: a `#/product/…` in the URL names an item that did not exist until the feed
// landed, so routing any earlier would have bounced every deep link back to the feed.
route();

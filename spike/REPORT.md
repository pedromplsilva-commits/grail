# Technical spike — Pokémon TCG Watcher

**Run:** 2026-09-29 · **Status:** complete · **Code:** throwaway, not production

Three questions were asked before building. All three are answered, and two of the three answers
contradict what the brief and the UX spines currently assume.

| # | Question | Answer |
|---|---|---|
| 1 | Can we get the data at all? | **continente.pt yes, toysrus.pt no.** |
| 2 | Do product titles name the expansion? | **Yes** — the operator's assumption holds. |
| 3 | What percentage matches automatically? | **79%** of live non-Japanese product. **46%** of the live catalogue overall. |

---

## 1. Can we get the data?

### toysrus.pt — blocked

Its own advertised sitemap (`https://www.toysrus.pt/sitemap.xml`, named in its own `robots.txt`)
returns **HTTP 403** behind a Cloudflare managed challenge — `Just a moment…`, with
`challenges.cloudflare.com` in the CSP. We did not retry; the brief's rule is to back off on the
first challenge response and we honoured it.

Zero toysrus.pt product data was obtained. Not one URL.

> **This promotes a risk to a requirement.** The brief listed the Tradedoubler affiliate product
> feed as the preferred ingestion route for toysrus.pt. It is now the *only* route. If the affiliate
> feed does not materialise, **toysrus.pt cannot ship in v1** and the launch retailer list is
> continente.pt alone.

### continente.pt — open, by the sanctioned path only

`robots.txt` is a standard Salesforce Commerce Cloud profile. It disallows, among others:

```
Disallow: /*?start=      Disallow: /*?srule=
Disallow: /*?prefn       Disallow: /*?prefv
Disallow: /*?cgid        Disallow: /*ver-todos*
Disallow: /pesquisa      Disallow: /search
```

Those are exactly the parameters SFCC uses for category pagination, sorting, faceting, and "show
all". **Category-page crawling is off the table.** The sitemap is explicitly offered
(`Sitemap: https://www.continente.pt/sitemap_index.xml`) and product detail pages are not
disallowed, so that is the sanctioned path — and the only one.

What we got:

| Step | Result |
|---|---|
| `sitemap_index.xml` → product sitemaps | 6 files, ~4 MB each, all HTTP 200 |
| Total product URLs | **107,139** |
| Matching Pokémon | **198** |
| Of those, TCG (not plush, puzzles, figures) | **52** |

> **The brief says continente.pt carries "roughly four" Pokémon TCG SKUs.** It carries 52 — a 13×
> error. continente is not the marginal launch retailer, it is the *viable* one. That reverses the
> two retailers' importance, and it does so at exactly the moment toysrus.pt turned out to be
> unreachable.

---

## 2. Is the sitemap trustworthy? No — half of it is dead

Every one of the 52 TCG URLs was probed with a `HEAD` request, 1.5s apart.

```
live (200)          : 26/52   50.0%
dead (302 → /)      : 26/52   50.0%
```

A delisted SKU **302-redirects to the homepage**. It does not 404, and it does not disappear from
the sitemap. So:

- The sitemap is a *superset* of the catalogue, not the catalogue.
- Liveness must be verified per URL; presence in the sitemap proves nothing.
- `302 → https://www.continente.pt/` is the delisting signal, and the ingestion pipeline has to
  recognise it. Following redirects naively yields 26 copies of the homepage parsed as products.

The half-life here is short: these URLs were published by continente's own sitemap, generated
recently, and half were already gone.

---

## 3. Can we detect stock? Yes — trivially

Every live product page carries one `application/ld+json` block:

```json
{
  "@type": "Product",
  "name": "Pokémon – Cartas TCG: Booster Perfect Order",
  "sku": "8763460",
  "image": ["https://www.continente.pt/dw/image/v2/BDVS_PRD/…/8763460-frente.jpg?sw=280&sh=280"],
  "offers": {
    "@type": "Offer",
    "priceCurrency": "EUR",
    "price": "5.99",
    "availability": "http://schema.org/OutOfStock"
  }
}
```

| Field | Present on |
|---|---|
| `name` | 26/26 |
| `sku` | 26/26 |
| `price` | 26/26 |
| `offers.availability` | 26/26 |
| `image` | 26/26 |

**Restock detection is one GET and one JSON parse.** No headless browser, no DOM scraping, no
rendering, no JS execution. This is the single best piece of news in the spike — it makes the
polling loop cheap enough that latency is a scheduling decision rather than an infrastructure one.

State at probe time: **20 InStock / 6 OutOfStock**.

### The image field answers a design question too

continente serves one canonical `…-frente.jpg` per SKU from a Demandware CDN. Three things follow,
all of which land in `DESIGN.md` Open Question 7:

- **The default URL is under-resolution.** JSON-LD emits `?sw=280&sh=280`. The CDN honours arbitrary
  sizes — we fetched the same asset at 800×800 (HTTP 200, 75 KB) — so the URL must be **rewritten for
  the display density**, not used verbatim. At 280px a two-up retina card would be visibly soft.
- **The assets are square with white baked in.** Not transparent, not trimmed. At a square-ish image
  well there are no pillarbox bars, so the well fill is never seen behind a real product image. The
  derived dark-mode well colours govern the fallback and the pillarbox case only.
- **The packshots are loud.** Full-bleed foil artwork, heavily saturated. Six of these in a two-up
  grid will compete with the yellow alert surface that the whole "calm base, loud exception" design
  depends on. Worth a look before the feed is built.

The no-image fallback in DESIGN.md is still needed, but at 26/26 images present it will be rarer
than assumed.

---

## 4. Do titles name the expansion? Yes — and the slug is a faithful proxy

The match rate was originally measured against URL slugs, because slugs were all we had. We then
fetched the real `JSON-LD.name` for all 26 live products and compared, under identical
normalisation:

```
slug != real title : 0/26
```

**Perfect fidelity.** The measurement below is sound, and — usefully — the slug alone is sufficient
for classification, which means expansion matching can happen at sitemap-read time, before any
product page is fetched.

### The match rate

Strict normalisation only: accent-fold, lowercase, collapse separators, longest-set-name-first
substring. No fuzzy matching, deliberately — per the matching ladder in EXPERIENCE.md.

| Population | Matched | Rate |
|---|---|---|
| All 52 sitemap TCG SKUs | 27 | 51.9% |
| …excluding Japanese-version product | 27 / 40 | 67.5% |
| **Live 26 only** | 12 | 46.2% |
| **Live, excluding Japanese-version** | **11 / 14** | **78.6%** |

The last row is the number that matters. The brief set the threshold at *"if it lands below roughly
60–70%, the unmatched bucket becomes the feed and the IA needs a different primary axis."*

**79% clears it. The set-grouped information architecture survives.** But read the next two sections
before treating that as settled.

---

## 5. The Japanese-version problem (new — not anticipated anywhere)

**12 of the 26 live TCG SKUs — 46% of the entire live catalogue — are Japanese-version product.**

| Retailer title | Real set |
|---|---|
| Anciet Roar – Versão Japonesa | Ancient Roar |
| Battle Partners – Versão Japonesa | Battle Partners |
| Booster Abyss Eye – Versão Japonesa | Abyss Eye |
| Cyber Judge – Versão Japonesa | Cyber Judge |
| Glory of Team Rocket – Versão Japonesa | Glory of Team Rocket |
| Mega Brave – Versão Japonesa | Mega Brave |
| Mega Symphonia – Versão Japonesa | Mega Symphonia |
| Night Wanderer – Versão Japonesa | Night Wanderer |
| Nihil Zero Pack – Versão Japonesa | Nihil Zero |
| Ninja Spinner Pack – Versão Japonesa | Ninja Spinner |
| Raging Surf Pack – Versão Japonesa | Raging Surf |
| Stellar Miracle – Versão Japonesa | Stellar Miracle |

These titles **do** name their expansion, in romanised English, correctly. They fail to match for a
reason nothing in the planning documents predicted: **TCGdex carries these sets only under the `ja`
locale, in Japanese script.** The `en` locale has no entry for any of them. We verified directly —
`Night Wanderer`, `Mega Brave`, `Mega Symphonia`, `Cyber Judge`, `Battle Partners`, `Raging Surf`,
`Stellar Miracle`, `Ancient Roar`, `Abyss Eye`, `Ninja Spinner` all return `NOT IN en`.

So this is not a title-quality problem and not a matching-algorithm problem. It is a **reference-data
coverage gap**, and it affects nearly half the live catalogue.

**The obvious fix does not work.** We checked whether the `ja` locale could simply be joined to `en`
by set ID. It cannot — the two locales use different ID spaces, and only **4 of 186** `ja` set IDs
appear in `en` at all. Nor does the `ja` payload carry a romanised name field; it carries Japanese
script and nothing else:

```json
{"id":"M1S","name":"メガシンフォニア"}   // Mega Symphonia
{"id":"M1L","name":"メガブレイブ"}       // Mega Brave
{"id":"M4", "name":"ニンジャスピナー"}    // Ninja Spinner
```

**TCGdex has no romanised Japanese set names anywhere.** Whatever we do here, TCGdex alone will not
solve it.

### Resolved in UX, 2026-09-30 — grouped, not named

The operator's call: **Japanese-version product becomes its own top-level collection and filter entry**,
with print run classified *before* set matching rather than as a consequence of it. Replayed against the
26 live SKUs, Unmatched falls from 46% to **12%** — 12 Japanese, 5 Pitch Black, 4 Chaos Rising, 3
Unmatched, 1 Perfect Order, 1 Mega Evolution. It also removes the `Glory of Team Rocket` false positive,
because that product is routed on its print run before any substring match is attempted.

This contains the problem; it does not close it. The structural rules that keep the eventual fix a data
drop rather than a rewrite are in `EXPERIENCE.md` § Expansion Matching. **Choosing the source is still
architecture's decision**, and the options are unchanged:

1. **Hand-maintain a romanisation table** keyed on the `ja` set ID — roughly 20 entries covers
   everything currently on shelves. Cheapest by far, and the table is small enough to eyeball. It
   rots at each new Japanese set, which is ~6/year. Probably the right v1 answer.
2. **Add a second reference source** that carries romanised Japanese set names. Solves it properly
   and permanently, at the cost of a second integration, a second failure mode, and a second
   licence to read.
~~3. Treat Japanese-version product as its own top-level axis in the IA.~~ **Adopted** — that is the
   UX decision described above. It is what makes the problem survivable in the meantime, but it does
   **not** remove the need for (1) or (2): a top-level Japanese collection with no sets inside it is
   a holding pattern, not an answer.

---

## 6. Two false positives — worse than the misses

Strict substring matching produced two **confidently wrong** answers:

| Title | Matched to | Should be |
|---|---|---|
| `Glory of Team Rocket – Versão Japonesa` | **Team Rocket** (2000, Base era) | Glory of Team Rocket (SV11B) |
| `Mega Evolution Perfect Order Blister` | **Mega Evolution** | Perfect Order |

The first is a 25-year miss. The second is longest-name-first backfiring: `mega evolution` is one
character longer than `perfect order`, so it wins, despite `Perfect Order` being the actual
expansion and `Mega Evolution` being the series.

**This matters more than the raw rate.** EXPERIENCE.md's matching ladder routes low-confidence
matches to operator confirmation, but a strict substring hit *presents as high confidence*. It will
sail past the gate. A user watching "Team Rocket" gets alerted for a Japanese SV11B booster; a user
watching "Perfect Order" never hears about the blister that is literally named after it.

Two mitigations, both cheap:

- **Never match a set name that is a strict substring of another set name in the same title.** If
  both `Team Rocket` and `Glory of Team Rocket` are candidates, the longer one wins on *containment*,
  not on length. (The current sort is by length, which is a proxy that fails here.)
- **Prefer set over series.** `Mega Evolution` is a series in TCGdex; `Perfect Order` is a set. When
  a title yields both, the set is the answer.

Also worth noting: the retailer's own titles contain typos — **`Anciet Roar`** (Ancient Roar) and
**`Ckecklane`** (Checklane). Exact matching is brittle against these. The fuzzy-matching exclusion in
the matching ladder was a deliberate design decision and this report does not reopen it — but it does
show the cost is real and not hypothetical.

---

## 7. TCGdex is bigger than the UX assumes

Measured live from `api.tcgdex.net/v2`:

| | Spines assume | Actually |
|---|---|---|
| English sets | 161 | **220** |
| English series | 12 | **21** |
| Japanese sets | — | **186** |

The two-level expansion filter in EXPERIENCE.md was sized against 12 series / 161 sets. At 21 series
and 220 sets the first level nearly doubles, which is a scroll-length and grouping problem in a
filter that was designed to fit a phone screen. Worth re-checking before it is built.

The API remains free, key-less, MIT-licensed, and responsive — that part of the plan holds.

---

## Verdict

**Build it — but the launch plan changes.**

| Planning assumption | Status |
|---|---|
| toysrus.pt reachable by crawl | **False.** Cloudflare-blocked on its own sitemap. Affiliate feed is now mandatory. |
| continente.pt has ~4 TCG SKUs | **False.** 52 in the sitemap, 26 live. |
| Retailer titles name the expansion | **True.** Operator's assumption confirmed, slug is a faithful proxy. |
| Match rate clears 60–70% | **True, narrowly.** 78.6% on live non-JP product. |
| Stock is detectable | **True, and cheaply.** JSON-LD availability on 26/26. |
| Sitemap reflects the catalogue | **False.** 50% stale; 302→home is the delisting signal. |
| TCGdex = 161 sets / 12 series | **False.** 220 / 21. |

Two new problems that no planning document contains: **the Japanese-version reference-data gap**
(46% of live stock) and **confident false-positive matches**. Neither is a blocker. Both need a
decision before the matching ladder is implemented.

---

## Appendix — what is in this folder

```
probe-liveness.mjs      HEAD-sweep the 52 TCG URLs; classify 200 vs 302→home
probe-jsonld.mjs        GET the 26 live pages; extract name/sku/price/availability
match-rate.mjs          normalise titles, match against TCGdex sets, classify misses

data/robots-www.toysrus.pt.txt      as fetched
data/robots-www.continente.pt.txt   as fetched
data/cont-prod-{1,4,8,12,16,20}.xml six product sitemaps
data/cont-pokemon-urls.txt          198 Pokémon URLs of 107,139
data/tcgdex-sets-en.json            220 sets
data/tcgdex-series-en.json          21 series
data/tcgdex-sets-ja.json            186 sets
data/match-results.json             per-product match outcome
data/liveness.json                  per-product 200/302 outcome
data/jsonld.json                    per-product name/sku/price/availability
data/pages/p1.html                  one full product page, kept as a parsing reference
```

**Politeness:** every request used a browser user-agent, ran serially with a 1.5–4s delay, and
touched only paths `robots.txt` permits. Total requests across the whole spike: fewer than 150. The
single Cloudflare challenge was not retried.

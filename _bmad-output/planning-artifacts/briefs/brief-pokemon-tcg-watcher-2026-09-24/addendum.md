---
title: "Addendum: Pokemon TCG Watcher"
status: living-reference
created: 2026-09-24
updated: 2026-10-02
---

# Addendum: Pokemon TCG Watcher

Technical depth gathered during product-brief discovery, preserved for the PRD and architecture
work. This is a reference document, not a narrative. Density is intentional.

## How to read the evidence tags

Every load-bearing claim carries one of these. Do not treat them as interchangeable.

| Tag | Meaning |
| --- | --- |
| `[probe]` | Directly observed in an HTTP response during the 2026-09-24 discovery probe |
| `[public doc]` | Stated in vendor or platform documentation, linked in Sources |
| `[third-party]` | Claimed by a commercial vendor, directory or press article, not verified |
| `[inference]` | Reasoned from platform defaults or indirect signals. Not confirmed. |
| `[not established]` | Looked for and not found, or not testable within probe limits |

## Probe methodology and its limits

Discovery probe run **2026-09-24**. Deliberately minimal: no more than a couple of requests per
host, realistic browser user-agent, no attempt to bypass, solve or evade any protection
encountered.

**Not recorded, and material to interpreting the results:** exact request count per host, source
IP type and country, pacing, and timestamps. This matters most for continente.pt, where "no
challenge issued" is the basis of its ranking as the most tractable site — a handful of
unchallenged requests says close to nothing about behaviour under sustained polling.

**Validity:** platform, edge and robots.txt findings should be re-verified before architecture
commits to them. Bot mitigation posture changes without notice. Nothing here establishes rate
limits, and no claim in this document has been tested under sustained load.

---

## continente.pt

- **Platform:** Salesforce Commerce Cloud (B2C / Demandware). `[probe]` — response headers carry
  `dwanonymous_*`, `dwsid`, `dwac_*`, `cqcid`, `x-dw-request-base-id`, and robots.txt disallows
  the SFCC controller `/Search-Show`. Replatformed with OSF Digital circa 2021 for Sonae MC
  `[third-party]`.
- **Edge and bot mitigation:** Cloudflare (`cf-ray`, `cf-cache-status`) plus an internal proxy
  (`x-l11-trace`) `[probe]`. No challenge issued during the probe `[probe]` — but see probe
  limits above; behaviour under sustained polling is `[not established]`.
- **robots.txt — disallows** `[probe]`: `/pesquisa`, `/search`, `/Search-Show`, `*q=*`,
  `/*?cgid`, `/*?start=`, `/*?prefn`, `/*?prefv`, `/quickview`, `/destaques/novidades`.
- **robots.txt — allows** `[probe]`: category pages and `/produto/...` PDPs.
- **Discovery mechanism (permitted by robots.txt):** sitemap index at `/sitemap_index.xml`
  including `*-product.xml` files `[probe]`. `lastmod` values were observed spanning the probe
  hour; the actual refresh cadence is `[not established]` and needs repeated observation.
- **API surface:** `[inference]` SFCC commonly exposes OCAPI (`/s/{site}/dw/shop/v2x/...`),
  SCAPI, and `Product-Variation` AJAX controllers returning JSON. Whether Continente enables any
  of these publicly was not tested.
- **Stock signal:** `[not established]`. No live PDP was inspected. See open question A3.
- **Catalogue:** `[probe]` approximately four Pokemon TCG SKUs, observed 2026-09-24, at
  `/brinquedos-e-jogos/jogos/jogos-de-cartas/pokemon/`. Related:
  `/brinquedos-e-jogos/pokemon/`, `/brinquedos-e-jogos/colecionaveis/`. Exact count not pinned.
- **Sanctioned alternative:** `[not established]`. No Continente affiliate product feed was found.
- **Known unknowns:** OCAPI/SCAPI reachability, per-IP rate limits, stock signal shape, sitemap
  refresh cadence, whether the catalogue restocks often enough to justify monitoring.

## toysrus.pt

- **Platform:** SAP Commerce Cloud (Hybris). `[probe]` — robots.txt names the origin host
  `accstorefront-toysrus-pt.cmkwu-toysrusib1-p2-public.model-t.cc.commerce.ondemand.com`, and
  the `x-sap-pad` response header is present.
- **Edge and bot mitigation:** Cloudflare with **managed challenge** `[probe]`.
  `GET /occ/v2/basesites` returned HTTP 403 with `cf-mitigated: challenge` and a JS interstitial.
  robots.txt itself served fine, likely cached.
- **robots.txt — disallows** `[probe]`: `/search*`, `/search/?text=*`, `/?query=*`, cart,
  checkout, account.
- **robots.txt — allows** `[probe]`: category pages (`/c/...`) and PDPs.
- **Discovery mechanism (permitted by robots.txt):** sitemap at `/sitemap.xml` `[probe]`.
  Contents and refresh cadence `[not established]`.
- **API surface:** Hybris OCC REST API `[inference]` very likely present at `/occ/v2/`, but
  gated by the same Cloudflare challenge `[probe]`. Endpoint shape `[not established]`.
- **Stock signal:** `[not established]`. See open question A3.
- **Catalogue:** strongest Pokemon TCG presence of the three `[probe]`, dedicated category at
  `https://www.toysrus.pt/Cartas-Pokemon/c/cartas-pokemon-pt`. SKU count not recorded.
- **Sanctioned alternative:** official Tradedoubler affiliate programme "ToysRus PT", programme
  211812, with a product feed covering toysrus.pt and babiesrus.pt `[third-party]`. Commission
  reported around 5% `[third-party]`, and rates go stale — verify at application.
- **Known unknowns:** OCC endpoint shape behind the challenge, feed refresh interval, whether the
  feed carries a genuine availability flag, catalogue size.

## elcorteingles.pt

- **Platform:** `[not established]`. Mirakl is used for the marketplace component
  `[third-party]`; the underlying commerce platform was not determined.
- **Edge and bot mitigation:** Akamai `[probe]` — `server: AkamaiGHost`. Aggressive: a plain
  request with a realistic browser UA for `/robots.txt` returned **HTTP 403 Access Denied** and
  set a `_bman` cookie, indicating Akamai Bot Manager fingerprinting `[probe]`. `[inference]`
  commercial scraper vendors describe the `.es` property as additionally Cloudflare-fronted,
  suggesting a multi-layer edge.
- **robots.txt:** `[not established]` — could not be read. Contents and rules are unknown. The
  brief's claim that search endpoints are disallowed here is an assumption, not a finding.
- **Discovery mechanism:** `[not established]`. Sitemap presence not checked.
- **API surface:** `[not established]`. No public JSON API found. Multiple paid third-party
  scraper APIs exist specifically for elcorteingles.es (Apify, Piloterr, RealDataAPI)
  `[third-party]` — a signal that direct access is non-trivial and actively defended.
- **Stock signal:** `[not established]`.
- **Catalogue:** Pokemon TCG present `[probe]` at
  `https://www.elcorteingles.pt/pokemon/brinquedos/jogos-puzzles-e-kits/cartas-coleccionaveis/`.
  Size not recorded.
- **Sanctioned alternative:** affiliate programmes via AWIN (reported from Feb 2024) and
  Adtraction (reported from Jun 2025) `[third-party]`. AWIN typically exposes a product feed
  `[inference]`. Likely the only sustainable route.
- **Known unknowns:** essentially everything behind the bot wall — robots.txt, platform, API,
  stock signal, catalogue size.

---

## Feasibility tiering — estimates, not measurements

No latency figure below has been measured. All are reasoned from platform behaviour and feed
norms. Confidence reflects how much evidence sits behind the approach, not how attractive it is.

| Site | Approach | Detection latency | Recurring cost | ToS / block risk | Confidence |
| --- | --- | --- | --- | --- | --- |
| continente.pt | Polite polling of category pages | Estimate, unvalidated: interval TBD | Hosting only | Medium — SFCC names this pattern | Low-medium |
| continente.pt | Sitemap `lastmod` diff | Bounded by cadence, cadence unknown | Hosting only | Low — permitted path | Medium |
| toysrus.pt | Tradedoubler product feed | Hourly `[inference]` | Free; earns commission | Low — sanctioned | Medium |
| toysrus.pt | Headless browser vs. challenge | Minutes, fragile | Compute, likely proxies | High — challenge evasion | Low |
| elcorteingles.pt | AWIN product feed | Hourly to daily `[inference]` | Free; earns commission | Low — sanctioned | Low-medium |
| elcorteingles.pt | Paid third-party scraper API | `[not established]` | Per-request vendor fee | Medium — outsourced, not removed | Low |

## Cross-cutting constraints

- **Internal search is off-limits on both verified sites.** continente.pt and toysrus.pt both
  disallow search paths and query parameters `[probe]`. Any compliant design polls category
  listing pages, sitemaps and known PDPs — never search endpoints. elcorteingles.pt is
  `[inference]` only, since its robots.txt is unreadable.
- **Affiliate feeds are the sanctioned data path, but they are slow.** Two of three retailers
  publish product feeds carrying availability flags `[third-party]`. Typical refresh is hourly to
  daily. Good enough for *new product* detection; possibly too slow for *restock* detection.
- **Sub-minute polling is a named block signature on SFCC (continente.pt).** Salesforce
  documentation explicitly names "product restock checkers" hitting category pages, PDPs and
  `Product-Variation` calls as a crawler pattern rate-limited at the CDN layer `[public doc]`.
  `[inference]` Cloudflare managed challenge and Akamai Bot Manager are expected to treat the
  same pattern similarly, but this is not verified for toysrus.pt or elcorteingles.pt.
- **Industry norms for monitor tools** `[third-party]`: poll a small fixed endpoint set every few
  seconds to a few minutes, rotate residential proxies, cache-bust, prefer JSON/variation
  endpoints over full HTML. Proxy rotation and challenge solving carry recurring cost and
  escalating ToS risk.

## Competitive landscape

- ~~**No Portugal-specific restock alert service exists.**~~ **Falsified 2026-10-02.** The original
  finding — discovery search across web results and public Discord directories, operator-confirmed
  2026-09-24 `[probe]` — missed **SealedWatch** (sealedwatch.com), a Portuguese-operated price and
  stock comparison service already covering 81 Portuguese and 60 Spanish stores `[probe]`. Brief
  risk #5 is not a future risk; the incumbent is live and ahead on coverage. Full teardown in
  § SealedWatch. The search missed it because it looked for *restock alert* services and Discord
  bots; SealedWatch presents as a *price comparison* site with alerts attached, and delivers over
  Telegram and e-mail rather than Discord.
- EU and global Discord-first services `[third-party]`: PokePings, Pokemon Restocks and Alerts,
  Poke RestockR, PKMN Alerts, PokeNotify, and Pokeping — the last explicitly covering European
  restocks including Portuguese-language cards.
- **Delivery is overwhelmingly Discord**, with iOS and web push as the common paid upsell.
- Open-source reference: `Prince25/StockAlertBot` (Python). Licence and last-commit date not
  checked — confirm both before reading or reusing.
- **Implication:** the differentiator is not technology. It is Portugal-specific retailer coverage
  and accuracy — a focus moat, not a technical one. **And SealedWatch already holds that moat.**
  Revisit positioning before building further: see § SealedWatch → *What this does to the brief*.

## SealedWatch

Teardown added 2026-10-02. All `[probe]` claims here were read from HTTP responses to
sealedwatch.com on that date: the home page, `/products`, `/stores` ("Para lojas"), `/terms`,
`/privacy`, and one product page. A handful of requests, public pages only, no account.

**They forbid automated extraction of their catalogue** (Terms §4) `[probe]`. SealedWatch must
therefore never become a data source for this app, at any stage. The retailer list below is a
*starting point for our own independent adapters*, and the price-comparison work the operator
wants later must read the retailers directly, never SealedWatch. This is a hard line, not a
preference — reading their aggregated catalogue would be both a terms breach and a dependency on
a competitor.

### What it is

Price and stock comparison for sealed TCG product, Portugal and Spain. Operated by a named
individual resident in Portugal `[probe]`. Not a shop: it holds no stock, takes no payment, and
**earns no commission on sales** `[probe]` — stated both in the terms and on the store-facing
page. Free tier plus Premium at €4,99/month or €49,90/year, billed through Stripe `[probe]`.

Self-reported scale, home page `[probe]`: 141 stores read, 2260 products, 15,558 listings
compared, 1180 restocks and price drops in 30 days. Covers Pokémon, Magic, One Piece, Lorcana,
Yu-Gi-Oh!, Digimon, Dragon Ball Super, Palworld and Riftbound.

### How they gather stock — the answer to the question asked

There is no clever trick. Their own description, across Terms §2–3 and the store-facing page
`[probe]`:

- **Automated reading of publicly accessible store catalogue pages.** Terms §2 describes the
  service as the reading of publicly accessible catalogues of Portuguese shops, presenting the
  prices and availability found there.
- **Only what is already public.** The store-facing page promises shops the same catalogue any
  visitor sees, explicitly "com pausas entre pedidos" — **deliberate delay between requests**.
  Politeness is a stated product promise to retailers, not an implementation detail.
- **No affiliate feeds, no retailer APIs, no user reports** are mentioned anywhere `[probe]`.
  `[inference]` It is page reading throughout.
- **Honest about the gap between reads.** Terms §3 states prices and availability may be stale or
  wrong, naming specifically the case of selling out *between two consecutive reads*, and that the
  shop's price at purchase always prevails. This is the same honesty rule EXPERIENCE.md imposes on
  us, written into their contract.
- **Opt-out by e-mail, effective the same day**, plus a correction form for a wrong price, stock
  or name `[probe]`. Retailer relations are a designed feature, not an afterthought.
- **Cadence:** marketing says "vigiados de segundo a segundo". What is actually observable is a
  global "última sincronização" timestamp on `/products` and a per-offer "Atualizado" column on
  each product page `[probe]`. The real interval is `[not established]`.

**The strategic implication, and it is the important one.** Their technique is exactly ours —
polite polling of public catalogue pages. The difference is entirely *breadth*: 81 Portuguese
stores against our 2. And breadth is cheap for them because the long tail of Portuguese TCG shops
runs Shopify and WooCommerce, not Salesforce Commerce Cloud behind Cloudflare and Akamai.
`[inference, not probed]` Most of the 81 are small independents whose stock state is readable
without fighting bot mitigation at all — Shopify in particular publishes a documented JSON
product endpoint. **We picked the three hardest sites in the market first.** continente.pt,
toysrus.pt and elcorteingles.pt are the enterprise outliers; toysrus.pt is still 403 for us, and
SealedWatch carries all three regardless. Verifying the Shopify/Woo inference is now the highest
-value probe available — see backlog task R0.

### Where the price data comes from, and where the catalogue comes from

These are two different questions with two different answers, and conflating them is the mistake
to avoid.

**Price and stock come from the shops, and only from the shops** `[probe]`. Every figure in a
comparison table is attributed to a named store, carries that store's own product title, and
carries its own "Atualizado" stamp. There is no wholesale feed, no distributor list, no
marketplace API, and no user submission anywhere in the pipeline. Cardmarket appears **only as an
outbound reference-market link** on a product page — a sanity check on whether a Portuguese price
is good in European terms — never as a row in the comparison. `[inference]` Nothing on the
public site suggests any price input other than the retailer's own catalogue page.

**The canonical catalogue is seeded independently of the shops, from release information.** The
evidence is a product page carrying **"no catálogo desde 11/08/2026"** as a field distinct from
"última leitura" `[probe]` — the product existed in their catalogue before the listings attached
to it. Three further signals:

- **Slugs are built from official set abbreviations plus format**: `me05-pitch-black-etb`. Set
  codes seen across the site include ME05, SV10, SV9, SV7, SV6a, SV5M, SV4K, SV3a, M1L, M1S, M3,
  M4, M5, and BT18 for Dragon Ball. These are the same codes our own collections reference data
  already uses — see § Collection / expansion reference data.
- **The filter axes are the canonical axes**: TCG, format, language (Inglês / Japonês / Chinês /
  Coreano). Not retailer-shaped at all.
- **Slugs are not mechanically derivable.** A constructed guess
  (`/product/sv10-glory-of-team-rocket-booster-box`) returned 404 `[probe]`, so the slug is
  curated per product rather than generated from a formula.

**The join between the two is fuzzy title matching.** The same product shows three different
store-supplied titles on one page `[probe]`: "Pokémon - Cartas TCG - Pitch Black Elite Trainer
Box" (Continente), "Pitch Black Elite Trainer Box" (The Kanto Market), "Pokémon Pitch Black Elite
Trainer Box - EN" (GG Lounge). They keep the store's string and attach it to the canonical
product. That is exactly the matching problem this addendum already describes, and it is the
piece that makes 81 adapters produce one readable page instead of 81 unrelated rows.

**What this means for us, concretely.** The order of work is: canonical catalogue first, seeded
from set + format + language reference data we already hold; then adapters that produce offers;
then a matcher that attaches an offer to a canonical product and says so honestly when it is not
confident. Backlog task R0e is the gate, and it is upstream of every adapter beyond the first
two. `/calendar` is Premium-gated and cites no sources; where *their* release information comes
from is `[not established]`.

### Data model worth replicating

Their model separates two things this app currently conflates. We key products as
`retailer:sku` and group them into set sections; one physical product sold by eight shops is
eight unrelated rows to us. They model it properly `[probe]`:

| Theirs | Shape | What we have |
| --- | --- | --- |
| **Produto** (canonical) | TCG, set, format, language — e.g. `me05-pitch-black-etb` | No canonical layer; `FeedItem` is a retailer listing |
| **Anúncio** (listing/offer) | store, price, shipping, total with shipping, stock, updated-at, the store's own product title, outbound link | This is what `FeedItem` actually is |
| **Loja** | first-class entity, with country flag, opt-out state | `RETAILERS` is a two-entry label map |

Everything the operator wants later hangs off that split:

- **Cheapest is cheapest delivered.** Their framing is that the cheapest product is the one in
  stock; the comparison table sorts on price *with shipping*, not list price `[probe]`.
- **Unknown shipping is stated, not guessed.** Where a shop does not publish shipping, they say
  so and state the threshold at which it would stop being cheapest `[probe]`. Worth copying
  exactly — it is the same refusal-to-invent rule we applied to the sold-out narrative.
- **Per-offer freshness**, not just per-crawl. Our `takenAt` is one timestamp for the whole feed;
  with 81 stores on independent schedules it has to move onto the offer.
- **Price history** over 7/30/90/180/365 days and all time, with min and max on sale and a count
  of changes `[probe]`.
- **Buy signal derived from that history** — the product page renders a plain sentence judging
  the current price against the usual one `[probe]`. This is the "good time to buy" feature the
  operator asked for, and it needs only the history table.
- **Events are restock *and* price drop.** Our event log has `new-listing`, `restock`, `sold-out`,
  `delisted`; a price-drop kind is missing and is half of their alert value.
- **External reference market.** Product pages link out to Cardmarket as a sanity check on
  whether a Portuguese price is good in European terms `[probe]`.
- **Format taxonomy**, reusable as-is: Booster Box, Elite Trainer Box, Booster Bundle, Collection
  Box (incl. UPC), Blister, Tin, Deck.
- **Release calendar** as a separate surface.

### Where their model and our constraints diverge

- **Outbound clicks.** Privacy §2 says they log followed store links in order to report referred
  traffic to each shop `[probe]`. That is a server-side click counter, and it is unobjectionable
  precisely because they take no commission — the link is not an affiliate link. **Resolved
  2026-10-02: the operator has dropped affiliate from this product entirely**, so our position is
  now theirs. The constraints that existed only to make affiliate honest (no server redirect
  endpoint, no `buyUrl` in a notification payload, mandatory disclosure above the CTA) were
  consequences of a commission relationship that no longer exists, and they go with it. The
  honesty rules that were never about affiliate — never assert stock without saying when we
  looked, never invent a price — are untouched.
- **Accounts.** They are passwordless, e-mail link or code only, and state plainly that control of
  the mailbox is control of the account `[probe]`. We have no accounts at all yet.
- **Delivery.** Telegram for immediate alerts, e-mail for a daily digest `[probe]`. We are
  building push, which is still unverified for lack of an EAS project id. Telegram would sidestep
  the entire native-vs-PWA push question that brief open-constraint #1 still hangs on.

### What this does to the brief

Not for me to decide, but it needs deciding before more build:

1. The "no incumbent" premise under the brief is gone. Coverage of 81 stores versus 2 is not a gap
   that closes by finishing v1 as specified.
2. Our differentiators are no longer coverage. Candidates that survive: a native mobile app
   (theirs is a web app `[inference]`), notification quality, and the editorial honesty the
   spines already demand. None are currently load-bearing in the brief.
3. The retailer backlog is the cheapest possible response, and it is now the main body of work.
   See `_bmad-output/planning-artifacts/retailer-backlog.md`.

## Open questions for architecture

### A. Answerable by additional probing

| # | Question | Method | Decision it unblocks |
| --- | --- | --- | --- |
| A1 | Is continente.pt OCAPI/SCAPI publicly reachable, and does it expose stock? | Try documented OCAPI/SCAPI paths, few requests | Whether polling can read JSON rather than HTML |
| A2 | What are continente.pt per-IP rate limits before Cloudflare intervenes? | Controlled ramp with backoff, logged | The polling interval in brief risk #1 |
| A3 | For each site, what is the canonical purchasability signal on a category tile vs a PDP, and do they ever disagree? | Inspect live PDP and category markup — JSON-LD `offers.availability`, add-to-cart state, stock badge, `Esgotado`/`Disponível` strings | The core "only purchasable items" requirement. **Highest priority — nothing works without it.** |
| A4 | What is continente.pt sitemap `lastmod` refresh cadence, really? | Poll sitemap hourly for several days, diff | Whether sitemap diffing alone can carry new-listing detection |

### B. Blocked — needs a different method or a commercial step

| # | Question | Method | Decision it unblocks |
| --- | --- | --- | --- |
| B1 | What does elcorteingles.pt robots.txt contain? | Blocked by Akamai. Try third-party cache/archive, or a real browser session | Whether ECI can ever be polled compliantly |
| B2 | What is the toysrus.pt OCC endpoint shape? | Blocked by Cloudflare challenge. Needs a real browser session to observe XHR traffic | Whether a feed-free fast path exists for the best catalogue |
| B3 | Do the Tradedoubler and AWIN feeds carry a genuine stock/availability flag? | Apply, inspect feed schema | Whether feeds can serve restock detection at all — this is brief risk #2 |
| B4 | What is the real feed refresh interval? | Observe after acceptance | The achievable latency floor on the sanctioned path |
| B5 | Does programme acceptance require an established audience? | Commercial — apply and find out | Whether the sanctioned path is available to a pre-launch product |

## Collection / expansion reference data

Added 2026-09-28 during UX discovery, when the IA changed to group products by expansion rather
than by retailer. The collection list became a live reference dataset requirement.

### Source selection

- **Do not build on pokemontcg.io** `[public doc]`. Deprecated: new registrations closed,
  existing keys work only through **2027-03-01**, migration directed to Scrydex (commercial,
  from ~$29/mo, ~160 req/day at entry tier).
- **Recommended canonical source: TCGdex** (`api.tcgdex.net`) `[public doc]`.
  Community-maintained, **MIT licensed**, no API key, no published hard rate limit (asks that
  you cache). Provides localised set names, `logo` and `symbol` images, stable IDs,
  `releaseDate`, `cardCount`.
- **Official but undocumented:** `https://www.pokemon.com/api/1/{locale}/expansions` `[probe]`
  returns `title`, `url`, `system` (series), `releaseDate`, `thumbnail`, and locale swapping
  works (`/es/` returns fully Spanish titles and series names). **Paginated at 12 items per
  call**, so it does not yield full history cheaply. Undocumented means no stability or licence
  guarantee. Useful as a cross-check on TCGdex, not as the primary source.
- Rejected: Cardmarket API (commercial, licence for redistributing expansion names unverified),
  Bulbapedia / Serebii / Pokellector (HTML only, no reuse licence).

### Shape

- **Counts, live query 2026-09** `[probe]`: TCGdex `en` = 161 sets, `es` = 145, `pt` = 128.
- **Two-level hierarchy, confirmed** `[probe]`: 12 series (`base`, `ex`, `dp`, `hgss`, `col`,
  `bw`, `xy`, `sm`, `swsh`, `sv`, `tcgp`, `me`). `me` (Mega Evolution) is current; Scarlet &
  Violet has concluded. Set objects carry a `serie` reference.
- Stable string IDs, ISO release dates, logo and symbol images with format suffixing.

### Localisation — the load-bearing finding

- **TCGdex `pt` is Brazilian Portuguese and it works** `[probe]` — real translations returned
  ("Coleção Básica", "Escarlate e Violeta", "Escuridão Absoluta"). Some recent sets remain
  untranslated, so expect roughly 33 gaps against the English list.
- **European Portuguese (pt-PT) is listed "coming soon" — not available** `[probe]`.
- **Portugal predominantly receives ENGLISH product** `[third-party]`. Portuguese-language print
  runs are produced in Brazil (COPAG) for the Brazilian market. Portuguese specialist retailers
  advertise English and Japanese stock explicitly.
- **Retailer titles are mixed-language** `[probe]`. Mainstream (Fnac.pt) uses English set names:
  "Scarlet & Violet — Prismatic Evolutions". Specialist (cubosluminosos.pt) uses Portuguese:
  "Pokémon Escarlate e Violeta — 1 Booster".

### Matching

Titles usually do contain the set name, but bundled with product-type noise (Booster, ETB,
Blister, Booster Box) and sometimes numeric series codes ("Scarlet & Violet 8.5").

No dedicated matching library exists `[not established]`. The one relevant prior art found
deliberately **rejects fuzzy matching** in favour of strict normalisation — accent folding,
lowercasing, punctuation to space, stripping print tags — plus hand-curated aliases.

**Design consequence:** store multilingual aliases per set (en + pt + es) and match retailer
titles against all three simultaneously. English-only misses specialist shops; Portuguese-only
misses Fnac entirely. An unmatched "Other" bucket and a manual alias override table are
mandatory, not optional — strict normalisation will not reach 100%.

### Update mechanism

- **No webhooks anywhere** `[probe]`. Polling is the only option. Poll TCGdex
  `/v2/{lang}/sets` (cheap, ~161 rows) and diff on set `id`.
- **Release cadence** `[third-party]`: roughly 4 main expansions plus 2-4 special sets per year.
  2026: Ascended Heroes (Jan 30), Perfect Order (Mar 27), Chaos Rising (May 22), Pitch Black
  (Jul 17), 30th Celebration (Sep 16), Delta Reign (Nov 6). **Daily polling is ample.**
- Translation lag `[inference]`: English lands fast, localised names lag by weeks. TCGdex
  publishes no SLA.

### Open questions

1. TCGdex real translation latency for new sets in `pt` — no published SLA.
2. Whether `pokemon.com/api/1/...` is stable, licensed for reuse, and paginable to full history.
3. Actual Portuguese-versus-English share of real Portuguese-retailer Pokemon TCG inventory.
4. Whether toysrus.pt and continente.pt titles name the expansion at all — neither was sampled
   for title conventions. Directly determines whether collection grouping is viable for v1.

## Sources

Accessed 2026-09-24; the collection reference section 2026-09-28; the SealedWatch section
2026-10-02.

- SealedWatch — https://sealedwatch.com
- SealedWatch catalogue and store filter — https://sealedwatch.com/products
- SealedWatch store-facing page — https://sealedwatch.com/stores
- SealedWatch terms — https://sealedwatch.com/terms
- SealedWatch privacy policy — https://sealedwatch.com/privacy
- Portuguese retailer backlog derived from the above — `../retailer-backlog.md`

- Continente / Salesforce Commerce Cloud case study — https://osf.digital/de-de/customers/success-stories/continente-case-study
- Continente replatform press coverage — https://www.computerworld.com.pt/2021/06/07/salesforce-e-osf-digital-juntas-na-remodelacao-do-continente-online/
- Continente Pokemon category — https://www.continente.pt/brinquedos-e-jogos/pokemon/
- Continente jogos de cartas / Pokemon — https://www.continente.pt/brinquedos-e-jogos/jogos/jogos-de-cartas/pokemon/
- Toys R Us PT Cartas Pokemon category — https://www.toysrus.pt/Cartas-Pokemon/c/cartas-pokemon-pt
- Tradedoubler ToysRus PT programme 211812 — https://directory.tradedoubler.com/es/programs/211812-ToysRus-PT
- El Corte Ingles PT cartas colecionaveis — https://www.elcorteingles.pt/pokemon/brinquedos/jogos-puzzles-e-kits/cartas-coleccionaveis/
- El Corte Ingles affiliate programme listing — https://www.affiliate-toolkit.com/program/el-corte-ingles/
- El Corte Ingles technographics (Mirakl) — https://www.appsruntheworld.com/customers-database/customers/view/el-corte-ingles-spain
- Salesforce B2C Commerce bot management — https://developer.salesforce.com/docs/commerce/commerce-solutions/guide/bot-management.html
- Salesforce B2C Commerce bot mitigation best practices — https://developer.salesforce.com/docs/commerce/commerce-solutions/guide/bot-mitigation-sk.html
- Salesforce SCAPI load shedding and rate limiting — https://developer.salesforce.com/docs/commerce/commerce-api/guide/throttle-rates.html
- OCAPI getting started — https://developer.salesforce.com/docs/commerce/b2c-commerce/references/b2c-commerce-ocapi/get-started-with-ocapi.html
- Apify El Corte Ingles scraper — https://apify.com/abotapi/elcorteingles-es-scraper/api
- Piloterr El Corte Ingles product scraper — https://www.piloterr.com/pt/library/el-corte-ingles-product
- PokeNotify — https://www.pokenotify.com/
- PKMN Alerts — https://pkmnalerts.com/
- StockAlertBot reference implementation — https://github.com/Prince25/StockAlertBot

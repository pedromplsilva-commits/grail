---
title: "Retailer coverage backlog — Portugal"
status: living-reference
created: 2026-10-02
updated: 2026-10-02
---

# Retailer coverage backlog — Portugal

Every Portuguese retailer known to sell sealed TCG product online, as a work queue. One row per
retailer, worked in priority order, each ending in either a live adapter or a recorded reason it
cannot be one.

## Where this list came from, and what that does and does not license

The 81 names below are the Portuguese stores listed in the public store filter on
sealedwatch.com, read 2026-10-02. Country is theirs, not inferred: each entry in that filter
carries a `data-flag` of `PT` or `ES`, and the 81 `PT` entries are reproduced here in full. The
60 `ES` entries are deliberately excluded — Spain is out of scope until Portugal is covered.

**This is a list of shop names, and nothing else travels with it.** SealedWatch's terms forbid
automated extraction of their catalogue. Consequences, which are not negotiable:

- No crawler, script or scheduled job of ours may ever read sealedwatch.com.
- No price, stock state, product mapping or shipping figure of theirs may enter our data, at any
  stage, including the price-comparison work planned later.
- Each retailer below is probed and read **directly and independently**, on its own terms,
  robots.txt and rate limits.

Knowing which shops exist is not a competitive asset; it is a phone book. The work is in the 81
adapters, and that work is ours to do.

## Status vocabulary

| Status | Meaning |
| --- | --- |
| `live` | Adapter in production, feeding the watcher |
| `probed` | HTTP behaviour and stock signal observed, not yet built |
| `blocked` | Probed and not readable compliantly; reason recorded |
| `backlog` | Named only. Domain not yet resolved, nothing probed |
| `declined` | Shop asked not to be read, or terms forbid it |

**`backlog` means nothing has been verified.** A name in this file is not evidence that the shop
exists, sells online, ships within Portugal, or is readable. Resolve the domain first, then probe.

## Working rules, inherited and non-negotiable

These apply to every adapter built from this list.

1. **Public catalogue pages only.** No internal search endpoints — both verified retailers
   disallow search paths in robots.txt, and that is the norm to assume everywhere else until
   shown otherwise.
2. **robots.txt is read and obeyed per host, before the first catalogue request.**
3. **Pauses between requests, always.** Politeness is a promise we make to retailers, the same
   way the incumbent does. A shop should never be able to tell we are there from its load graph.
4. **An opt-out channel must exist before breadth does.** A contact address and a same-day
   removal commitment are prerequisites for crawling the long tail, not a later nicety. See
   task R0d.
5. **Never evade a protection.** A challenge is a no. Record it as `blocked` and move on.
6. **Identify honestly.** One stable user-agent naming the service with a contact URL.

## Cross-cutting tasks

These gate the 81 and should land first.

| # | Task | Why it blocks the rest |
| --- | --- | --- |
| R0a | Probe 5 representative long-tail shops for platform and stock signal | The whole breadth plan rests on the unverified inference that these run Shopify/WooCommerce and are readable without fighting bot mitigation. If false, the backlog is worth far less. **Do this first.** Start with the three resolved domains below — R65 tcgportugal.com, R64 tcghaven.pt, R60 ptmerch.com — then resolve two more |
| R0b | Build a generic Shopify adapter | `[inference]` If a meaningful share of the 81 are Shopify, one adapter plus a per-shop config covers them. Shopify publishes a documented product JSON endpoint; confirm per shop that it is enabled and permitted |
| R0c | Build a generic WooCommerce adapter | Same argument, second most likely platform |
| R0d | Stand up the retailer contact + opt-out channel | Rule 4. An e-mail address, a published removal promise, and a correction route for a wrong price or name |
| R0e | Introduce the canonical-product / offer split | 81 shops selling the same ETB is unreadable without it. See addendum § SealedWatch → *Data model worth replicating*. Blocks price comparison entirely |
| R0f | Move the freshness stamp from the crawl to the offer | With 81 independent schedules, one feed-level `takenAt` stops being true. EXPERIENCE.md's honesty rule depends on this |
| R0g | Add a `price-drop` event kind | Half the alert value, and a prerequisite for "a good time to buy" |

## Priority

Build order is readability first, not brand size. The three enterprise retailers already probed
are the hardest sites in the market and two of them are not currently readable at all; they
should stop being the critical path.

1. **R0a–R0g** above.
2. Shops confirmed Shopify or WooCommerce, cheapest adapter first.
3. Specialist TCG shops with the deepest sealed catalogues.
4. The enterprise three, as and when they become tractable.

## Portugal — 81 retailers

Domains are marked `[to resolve]` rather than guessed. Resolving a domain means confirming the
shop's own site, not a marketplace page or a social profile.

Three domains were resolved 2026-10-02 from general web search results, not from SealedWatch:
R60, R64, R65. They are recorded as resolved but **not probed** — the platform column stays
`[to probe]` until a request has actually been made to the host and its robots.txt read.

| # | Retailer | Domain | Platform | Status |
| --- | --- | --- | --- | --- |
| R01 | AD Card Collectibles | `[to resolve]` | — | backlog |
| R02 | Ajogar | `[to resolve]` | — | backlog |
| R03 | Arena Porto | `[to resolve]` | — | backlog |
| R04 | Arkay | `[to resolve]` | — | backlog |
| R05 | Biridama | `[to resolve]` | — | backlog |
| R06 | Brokards | `[to resolve]` | — | backlog |
| R07 | Byulverse | `[to resolve]` | — | backlog |
| R08 | CardFever | `[to resolve]` | — | backlog |
| R09 | Centroxogo | `[to resolve]` | — | backlog |
| R10 | Charbinder | `[to resolve]` | — | backlog |
| R11 | Conbini | `[to resolve]` | — | backlog |
| R12 | Conflux Games | `[to resolve]` | — | backlog |
| R13 | Continente | continente.pt | Salesforce Commerce Cloud | **live** |
| R14 | Creative Toys | `[to resolve]` | — | backlog |
| R15 | Dat Luck | `[to resolve]` | — | backlog |
| R16 | Diver | `[to resolve]` | — | backlog |
| R17 | Drawphase | `[to resolve]` | — | backlog |
| R18 | Drawstep | `[to resolve]` | — | backlog |
| R19 | DUO Collectibles | `[to resolve]` | — | backlog |
| R20 | El Corte Inglés | elcorteingles.pt | Akamai edge | blocked — robots.txt unreadable, see addendum B1 |
| R21 | Fnac | `[to resolve]` | — | backlog |
| R22 | Gator Cards | `[to resolve]` | — | backlog |
| R23 | Geek Haven | `[to resolve]` | — | backlog |
| R24 | GeekShop | `[to resolve]` | — | backlog |
| R25 | GG Lounge | `[to resolve]` | — | backlog |
| R26 | Heimdall Geek Store | `[to resolve]` | — | backlog |
| R27 | Iberian Cards | `[to resolve]` | — | backlog |
| R28 | Jotta Collectz | `[to resolve]` | — | backlog |
| R29 | KIZOKU | `[to resolve]` | — | backlog |
| R30 | Kult Games | `[to resolve]` | — | backlog |
| R31 | Loja dos Pops | `[to resolve]` | — | backlog |
| R32 | Loja Senhor Gato | `[to resolve]` | — | backlog |
| R33 | Loot Lab | `[to resolve]` | — | backlog |
| R34 | Lost Forge Store | `[to resolve]` | — | backlog |
| R35 | Lotus Valley | `[to resolve]` | — | backlog |
| R36 | Mana TCG | `[to resolve]` | — | backlog |
| R37 | ManaVault | `[to resolve]` | — | backlog |
| R38 | Masterpacks | `[to resolve]` | — | backlog |
| R39 | Mercadia | `[to resolve]` | — | backlog |
| R40 | Miniversos | `[to resolve]` | — | backlog |
| R41 | Monster Market | `[to resolve]` | — | backlog |
| R42 | Multiverse Geek House | `[to resolve]` | — | backlog |
| R43 | My TCG Academia | `[to resolve]` | — | backlog |
| R44 | MyPopMania | `[to resolve]` | — | backlog |
| R45 | Mystic Mirage | `[to resolve]` | — | backlog |
| R46 | NeoLenda | `[to resolve]` | — | backlog |
| R47 | O Quiosque | `[to resolve]` | — | backlog |
| R48 | OhliCards | `[to resolve]` | — | backlog |
| R49 | OportoGG | `[to resolve]` | — | backlog |
| R50 | Packpoint | `[to resolve]` | — | backlog |
| R51 | Papelinho | `[to resolve]` | — | backlog |
| R52 | PlayerSpot | `[to resolve]` | — | backlog |
| R53 | Pokebox | `[to resolve]` | — | backlog |
| R54 | PokeCN | `[to resolve]` | — | backlog |
| R55 | Pokelotas | `[to resolve]` | — | backlog |
| R56 | PokeStop TCG | `[to resolve]` | — | backlog |
| R57 | Pop Manga Portugal | `[to resolve]` | — | backlog |
| R58 | Press Start | `[to resolve]` | — | backlog |
| R59 | Psydeck | `[to resolve]` | — | backlog |
| R60 | PTMerch | ptmerch.com | `[to probe]` | backlog — domain resolved, not yet probed |
| R61 | Rorizlair | `[to resolve]` | — | backlog |
| R62 | Rota151 | `[to resolve]` | — | backlog |
| R63 | TCG Family | `[to resolve]` | — | backlog |
| R64 | TCG Haven | tcghaven.pt | `[to probe]` | backlog — domain resolved, not yet probed |
| R65 | TCG Portugal | tcgportugal.com | `[to probe]` | backlog — domain resolved, not yet probed |
| R66 | TCGShopTuga | `[to resolve]` | — | backlog |
| R67 | Templars Arena | `[to resolve]` | — | backlog |
| R68 | The Card Garden | `[to resolve]` | — | backlog |
| R69 | The Kanto Market | `[to resolve]` | — | backlog |
| R70 | Totobay | `[to resolve]` | — | backlog |
| R71 | Toys R Us | toysrus.pt | Cloudflare | blocked — 403 challenge; Tradedoubler feed is the sanctioned path |
| R72 | TradingTCG | `[to resolve]` | — | backlog |
| R73 | Trapcard | `[to resolve]` | — | backlog |
| R74 | Triplace Games | `[to resolve]` | — | backlog |
| R75 | Untradable Store | `[to resolve]` | — | backlog |
| R76 | Ventura Card Games | `[to resolve]` | — | backlog |
| R77 | Versus Gamecenter | `[to resolve]` | — | backlog |
| R78 | Vinticards | `[to resolve]` | — | backlog |
| R79 | Weatherlight Games | `[to resolve]` | — | backlog |
| R80 | ZetaTCG | `[to resolve]` | — | backlog |
| R81 | Zuka Cards | `[to resolve]` | — | backlog |

## Known gaps in this list

- **It is one source.** Any Portuguese shop SealedWatch does not carry is missing here. Worth a
  separate sweep later; shops too new or too small for them are exactly where an edge would be.
- **Some names may be Spanish shops that ship to Portugal**, or vice versa. The country flag is
  SealedWatch's classification and has not been independently checked.
- **Marketplace sellers are absent.** Whether Amazon.es, Worten or Fnac Marketplace third-party
  sellers count as retailers for our purposes is undecided.

## Sources

Accessed 2026-10-02.

- SealedWatch — https://sealedwatch.com
- SealedWatch product catalogue and store filter — https://sealedwatch.com/products
- SealedWatch store-facing page — https://sealedwatch.com/stores
- SealedWatch terms — https://sealedwatch.com/terms
- SealedWatch privacy policy — https://sealedwatch.com/privacy

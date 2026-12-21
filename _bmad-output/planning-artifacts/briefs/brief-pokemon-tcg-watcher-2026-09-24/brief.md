---
title: "Product Brief: Pokemon TCG Watcher"
status: final
created: 2026-09-24
updated: 2026-09-30
---

# Product Brief: Pokemon TCG Watcher

## Executive Summary

Pokemon TCG Watcher tells Portuguese collectors when Pokemon cards come back into stock, fast
enough that they can still buy them. It monitors the retailers that actually sell Pokemon TCG in
Portugal, detects newly-listed and restocked products, and pushes an alert with a direct link to
the product page so the buyer is one tap from buying.

No Portugal-specific restock alert service exists. This was found in discovery research and
independently confirmed by the operator. The established players are Discord-first and built
around US and large-EU retailers; Portuguese stock on toysrus.pt, continente.pt and
elcorteingles.pt is invisible to them unless a collector refreshes category pages by hand. That
gap is the opportunity. The product does not need to be faster than the global services or more
sophisticated than them. It needs to be the only one that is accurate about Portugal.

The plan is deliberately small at first: two retailers, one collector, a real alert loop that
works. It widens to friends and hobby enthusiasts once the alerts are trustworthy, and becomes a
paid service once people would miss it if it stopped.

## The Problem

Pokemon TCG stock in Portugal is unpredictable and thin. Mainstream retailers list a handful of
SKUs, restock without announcement, and sell through quietly. Collectors cope by manually
refreshing a mental list of category pages, several times a day, and still miss things. The loss
is real but invisible: you never learn about the restock you missed.

Following the existing global services does not help, and costs attention — they surface
restocks at retailers a Portuguese collector cannot usefully buy from, so the alerts train the
collector to ignore alerts.

## The Solution

A web app and a mobile experience backed by a monitoring service that watches a configured set
of retailer sites and reports two events: **a product is newly listed**, and **a product is back
in stock**. Only purchasable items are **alerted on**. Out-of-stock listings, notify-me placeholders
and unavailable products generate no alert. They remain visible in the browse feed as demoted grey
cards, because a collector browsing still wants to know a product exists and is worth waiting for.
The distinction is between alerting and browsing, not between two catalogues.

Everything lands in one feed, grouped under the retailer's name, so the collector sees the
Portuguese Pokemon TCG market in a single view rather than as three separate browsing habits.
Every item carries a direct deep link to its product page, so acting on an alert is a tap, not a
search.

Detection is tiered by what each retailer permits, rather than by one polling interval applied
everywhere. Where a retailer publishes an official product feed, the watcher consumes the feed.
Where polite polling of permitted category pages is viable, it polls — `[ASSUMPTION]` no faster
than once per minute per page, backing off immediately on any challenge response, with the real
interval set during architecture. It never touches the internal search endpoints that the
covered retailers disallow.

**Measured 2026-09-29 by technical spike** (`spike/REPORT.md`), which replaces the two assumptions
that previously sat here:

- **toysrus.pt is unreachable.** Not only category pages — its own advertised `sitemap.xml` returns
  HTTP 403 behind the Cloudflare managed challenge. Zero product data was obtained. The Tradedoubler
  affiliate feed is therefore **the only route, not the preferred one**. If the feed does not
  materialise, toysrus.pt cannot ship in v1.

  **Reopened 2026-10-02.** Affiliate *revenue* was dropped from the product (see Vision), and that
  leaves the Tradedoubler route in an odd position: it was the only sanctioned way to read
  toysrus.pt, and joining a commission programme purely to obtain a product feed is a different
  proposition from joining it to be paid. **Undecided, deliberately** — the two live options are
  (a) join Tradedoubler as a publisher for feed access only and take no commission, or (b) drop
  toysrus.pt from v1 and let catalogue breadth across many reachable shops carry the coverage claim
  instead. Option (b) is now plausible in a way it was not before, because the strategy shifted on
  the same day toward reading many shops rather than two (see `addendum.md` § SealedWatch).
- **continente.pt is reachable and cheap.** Its `robots.txt` disallows the SFCC pagination and
  facet parameters (`?start=`, `?srule=`, `?prefn`/`?prefv`, `?cgid`, `*ver-todos*`), so category
  crawling is off the table and the sitemap is the sanctioned discovery path. Product detail pages
  are permitted and each carries a `application/ld+json` block with `price` and
  `offers.availability` — **26 of 26 sampled**. Restock detection is one GET and one JSON parse: no
  headless browser, no rendering. Latency becomes a scheduling decision rather than an
  infrastructure one.
- **The sitemap is not the catalogue.** Half the Pokémon TCG URLs it publishes (26 of 52) are dead,
  302-redirecting to the homepage. Liveness must be verified per URL, and that redirect is the
  delisting signal.

## What Makes This Different

**Portugal, accurately.** No competing service covers these retailers. The advantage is coverage
and correctness in a market others ignore, not technology.

**Working with retailers rather than against them.** The watcher reads whatever a retailer already
publishes for machines — a sitemap, a JSON-LD block on a product page, a product feed — and never
the paths its `robots.txt` disallows. That makes the data supply sanctioned and durable instead of
an arms race against bot mitigation, and it is also what lets coverage widen quickly: a shop that
publishes a sitemap and structured product data is a day's adapter, not a project.

**Signal, not noise.** Only buyable products. The competing firehose approach trains people to
ignore alerts; this should train them to trust alerts.

## Who This Serves

**The operator (now, and it is the author).** Wants to stop manually refreshing category pages
and stop missing restocks. Success is buying something they would otherwise have missed. The
operator tolerates rough edges and is the source of truth on whether alerts are useful.

**Portuguese hobby collectors (next).** Friends and enthusiasts who buy for collection or play,
shop these same retailers, and have the same blind spot. Success is trusting the alerts enough to
stop checking manually.

**Subscribers (later).** The same collectors, plus resellers, once coverage and reliability are
good enough that missing an alert costs real money.

## Success Criteria

**Does it work at all**
- Restocks and new listings on covered retailers are detected and alerted, not missed.
- Alerts arrive while stock is still purchasable. The measure is *stock secured*, not elapsed
  seconds. `[ASSUMPTION]` Target: for a majority of alerts, the item is still purchasable on an
  automated re-check N minutes after the alert is sent. N and the threshold to be set from
  observed restock durations after a few weeks of data.
- False alerts (item not actually purchasable) stay rare enough that the operator does not start
  double-checking before acting.

**Does anyone want it**
- The operator secures purchases they would have missed.
- Invited users keep notifications enabled rather than muting them.
- Users stop manually checking the retailer sites.

**Is it a business**
- Users say they would pay before being asked to.
- Coverage is wide enough that people check here first rather than checking a shop directly.

## Scope

**In, for the first version**
- Two retailers: **toysrus.pt** and **continente.pt**.
- Detection of newly-listed products and restocks. Alerts fire for purchasable items only.
- Unified feed grouped by Pokemon TCG expansion, with the retailer shown as a tag on each product.
  The full catalogue is browsable, including out-of-stock items shown as demoted grey cards.
- Push notification on detection. `[ASSUMPTION]` Push plus email as fallback; Discord and
  Telegram deferred until there are users asking for them.
- Direct deep link from every alert to the retailer's product page.
- Operator-level configuration: the operator adds and configures which retailers and categories
  are watched. All users see the same feed; per-user preferences arrive with accounts later.

**Explicitly out**
- Automatic add-to-basket, and anything driving a user's authenticated retailer session.
  Considered and rejected: prohibited by most retailer terms, risks the buyer's own account, and
  is the precise behaviour bot mitigation targets. Deep linking captures most of the benefit.
- elcorteingles.pt. Deferred: Akamai Bot Manager blocked even reading robots.txt during
  discovery, so it needs the AWIN product feed and is not a first-version problem.
- Retailer internal search endpoints. Disallowed by robots.txt on both v1 sites; `[ASSUMPTION]`
  the same applies to elcorteingles.pt, whose robots.txt could not be read.
- Price tracking, price history, collection management and portfolio valuation.
- Accounts, billing and subscription management.
- Anything resembling bulk or automated purchasing.

## Constraints

`[ASSUMPTION]` Solo build by the operator, no external budget beyond hosting and any paid data
access, no fixed deadline. Correct these before the PRD if wrong — they bound how much
infrastructure the detection design can justify.

**Resolved since this brief was written:** what "mobile" means. UX settled it as **native iOS as the
primary surface, native Android as the second**. Native was chosen for push delivery reliability, not
aesthetics — web push and PWA push on iOS have materially different delivery characteristics and the
core promise cannot absorb that risk. No web surface has been designed. See
`../../ux-designs/ux-pokemon-tcg-watcher-2026-09-24/EXPERIENCE.md`.

**Confirmed by the spike:** retailer product titles do name the expansion, as the operator assumed.
Against continente.pt's live catalogue, strict normalisation matched **11 of 14** non-Japanese TCG
products to a TCGdex set — **78.6%**, clearing the 60–70% threshold below which the unmatched bucket
would have become the feed. **The set-grouped information architecture survives.**

Two problems the spike found that no planning document anticipated, both of which need a decision
before the matching ladder is implemented:

- **Japanese-version product cannot be matched from TCGdex.** It is **46% of the live catalogue** (12
  of 26 SKUs). These titles name their set correctly in romanised English — Mega Brave, Night
  Wanderer, Cyber Judge — but TCGdex carries those sets only under the `ja` locale in Japanese
  script, under a separate ID space that does not join to `en`. This is a reference-data gap, not a
  matching failure, and TCGdex alone cannot close it.
- **Strict substring matching produces confident false positives.** `Glory of Team Rocket` matched
  the 2000-era `Team Rocket`; `Mega Evolution Perfect Order Blister` matched the *series* `Mega
  Evolution` rather than the *set* `Perfect Order`. Both present as high-confidence matches and so
  bypass the operator-confirmation rung of the ladder. A wrong match that nobody is asked to confirm
  is worse than no match.

## Key Risks and Open Questions

1. **Bot mitigation is the central technical risk.** Salesforce documentation explicitly names
   restock checkers as a pattern it rate-limits at the CDN layer. Polling too aggressively causes
   the blocking it is trying to outrun. Product feeds reduce this exposure but do not remove it,
   and **the shift to many retailers multiplies it** — the same politeness budget now has to be
   split across every shop, and the small ones are the least able to absorb a mistake.
2. **A product feed may refresh too slowly for restock detection.** Feeds typically refresh
   hourly to daily — fine for new listings, possibly inadequate for restocks. If so, the hybrid of
   feed plus polite polling becomes mandatory rather than preferred. This is risk #1 in practice.
3. **toysrus.pt has no route left that is both sanctioned and free of a commission relationship.**
   Cloudflare blocks direct reads outright, and the Tradedoubler feed now requires joining a
   programme whose payout the product has decided not to take. See the reopened spike note above;
   the decision is open, and v1 may simply ship without toysrus.pt.
4. ~~**Thin catalogue on continente.pt.**~~ **Retired by the spike.** The estimate of "roughly four
   TCG SKUs" was wrong by 13×: the sitemap lists 52 and 26 are live, with 20 in stock and 6 out at
   the time of probe. continente.pt is not the marginal retailer, it is the viable one — which
   matters more given toysrus.pt proved unreachable. The replacement risk is **catalogue churn**:
   half the sitemap's TCG URLs were already dead, so watches will go stale faster than expected and
   the product needs an honest story for a watched SKU that is delisted rather than out of stock.
5. **The moat is coverage, so it erodes if an incumbent adds Portuguese retailers.** Speed to
   trusted coverage matters more than feature depth.
6. **Reference data is incomplete for nearly half the live catalogue.** TCGdex has no romanised
   Japanese set names, and Japanese-version product is 46% of what continente.pt actually stocks.
   **Contained, not solved** — the operator decided on 2026-09-29 that Japanese product becomes its
   own top-level collection, so it is grouped honestly rather than dumped in Unmatched, and the UX
   fixes the structure so that naming its sets later is a data drop rather than a rewrite. What
   remains for architecture is the source: a hand-maintained romanisation table (~20 entries, rots
   ~6×/year) or a second reference feed. See `spike/REPORT.md` §5 and EXPERIENCE.md Q15.

Per-site technical constraints, evidence, probe methodology and the questions architecture must
resolve are in `addendum.md`. The measurements cited above — reachability, match rate, stock
signal, catalogue size and churn — come from the 2026-09-29 technical spike, written up with
methodology and raw data in `../../../../spike/REPORT.md`.

## Vision

The default way Portuguese Pokemon collectors find out that something is buyable. Broader retailer
coverage including elcorteingles.pt and specialist Iberian shops, then adjacent collectible
categories that share the same restock dynamics, then possibly Spain. **Affiliate was dropped
2026-10-02** — this product takes no commission on any purchase, which means the only thing it can
be paid for is being right, and the only lever it has on a user's purchase is telling them the
truth about it. Revenue, when it comes, is a paid tier, with the free tier kept genuinely useful so
the community that validates coverage has a reason to stay.

The long-term asset is not the scraper. It is being the most accurate map of what is actually in
stock in a market nobody else bothers to watch.

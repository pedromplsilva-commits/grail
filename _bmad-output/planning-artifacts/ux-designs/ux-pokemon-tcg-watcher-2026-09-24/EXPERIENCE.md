---
title: "EXPERIENCE: Pokemon TCG Watcher"
status: final
created: 2026-09-24
updated: 2026-10-06
sources:
  - ../../briefs/brief-pokemon-tcg-watcher-2026-09-24/brief.md
  - ../../briefs/brief-pokemon-tcg-watcher-2026-09-24/addendum.md
  - ./DESIGN.md
  - ./imports/ui-reference-001-notes.md
  - ./mockups/key-feed.html
  - ./mockups/key-feed-collections.html
  - ./mockups/key-feed-dark.html
  - ./mockups/key-match-confirmation.html
  - ./wireframes/flow-restock-alert-2026-09-28.excalidraw
  - ../../../../spike/REPORT.md
---

# Pokémon TCG Watcher — Experience Spine

> `DESIGN.md` and `EXPERIENCE.md` are **peer contracts**. Neither outranks the other.
> Where either conflicts with a mock, a wireframe or anything under `.working/`, **the spines win**.

Product context — problem, market, retailers, monetisation, risk — is in the
[brief](../../briefs/brief-pokemon-tcg-watcher-2026-09-24/brief.md) and its
[addendum](../../briefs/brief-pokemon-tcg-watcher-2026-09-24/addendum.md). Not restated here.

## Foundation

**Native iOS is the primary surface. Native Android is the second surface.** Native was chosen for
one reason and it is not aesthetics: **push delivery reliability**. The entire product fails if the
notification does not arrive while the stock is still purchasable. Web push and PWA push on iOS have
materially different delivery characteristics, and the product cannot absorb that risk. This answers
the brief's open PRD decision on what "mobile" means.

Design must not assume iOS-only idioms. Anything in the spine — navigation, sheets, gestures,
freshness placement — must survive the Android port without a rethink. Platform-specific polish is
allowed at the leaf level; the spine is shared.

**No UI framework has been selected beyond platform-native.** No component library, no cross-platform
runtime. `DESIGN.md` is the visual identity reference; this file is the behaviour.

Dark mode is committed on both platforms and follows the system setting. It is not a dimmed copy of
light mode: see `DESIGN.md` § Colors for the three rules that are not palette swaps, rendered as
[`key-feed-dark.html`](./mockups/key-feed-dark.html).

## Information Architecture

**Terminology.** A **set** is the unit in the TCGdex dataset (Pitch Black, Chaos Rising) and the thing a
product is matched to. A **series** is the level above it (Mega Evolution, Scarlet & Violet); **21
series collapse 220 sets** — counted live from the TCGdex `en` locale on 2026-09-29. Earlier drafts of
this document said 12 and 161; every figure below has been corrected, and the filter sizing it
implies is re-examined in Q17. **Collection** and **expansion** are used interchangeably with *set* in prose and in
user-facing copy, because that is what collectors say. In any table, token or field name, **set** is the
word that wins.

**Print run** is a separate axis from set, and every product has one: `EN` or `JA`. It is classified
from the retailer title before any set matching is attempted, so it is always known even when the set
is not. **Japanese** is therefore a top-level collection of its own, sitting beside the 21 English
series rather than inside them — see § Expansion Matching. Sets and print run are orthogonal: a product
has both, and neither is derived from the other.

**One infinite-scroll stream, grouped by set.** Every in-stock product for
"Chaos Rising" sits together under a Chaos Rising header; "Pitch Black" sits above it because it
released later. The **shop is a colourless tag on the card**, not a grouping.

This inverted the original retailer-grouped IA. The reason is structural, not preference: per-retailer
section headings and a single infinite feed cannot both be true — you either merge into one stream or
you break into per-retailer lists with their own paging. Grouping by collection resolves it, because a
collection is a property of the product rather than of the source, so one stream can carry all
retailers and still be sectioned.

**A card is a product; a product holds offers** (operator decision 2026-10-06). The feed used to show
one card per retailer listing, so the same Elite Trainer Box at three shops was three cards sitting
next to each other with three prices and no relationship drawn between them. It is now one card — one
physical box — carrying the lowest price, a count of how many shops have it, and nothing about which.
*Where* is the product detail page's only job.

This splits the app cleanly in two. The feed answers **what exists and is it buyable**; detail answers
**where from, and at what price**. Everything that follows — the single card tap target, the retired
CTA, the retailer offer rows, the uniform styling across those rows — falls out of that split rather
than being decided separately.

Two consequences are worth stating because they are easy to lose:

- **Merging is a guess, and it is flagged rather than confirmed.** Listings fold together on title
  similarity, with no operator step in between. The detail page says so when confidence is low. See
  Open Question 19.
- **The app never picks a shop.** Not by default, not by highlighting, not by sorting one to the top.
  It puts every price on one screen and stops. Price tagging — "worth buying now", "overpriced" — is a
  stated future goal and is deliberately not in v1: it needs price history, which the product does not
  collect yet.

### Surfaces

| Surface | Reached from | Purpose |
|---|---|---|
| **Push notification** | System, on detection | The product's actual front door. Retailer, product name, price and buyability must all be legible from the lock-screen banner alone, without unlocking. Rendered by the OS in its stock presentation on both platforms — see § Responsive & Platform. |
| **Feed** | App open · notification tap | One infinite stream of product cards, sectioned by collection, newest release first. Includes the Unmatched bucket at the tail. **The app's only root.** A card is a **product** — one physical box, with every shop stocking it folded behind it (2026-10-06). The feed answers *what exists and is it buyable*; it never answers *where from*. |
| **Sections and filters show only what has product behind them** | — | A collection with nothing in it does not appear in the feed and does not appear as a filter row. **Operator reversal, 2026-10-06**, against the earlier rule that all 21 English series are always listed: a filter row leading to an empty screen is a dead end dressed as a choice. A product that sold out recently stays visible, demoted — see § State Patterns. |
| **Filter — series** (level 1) | Feed header filter button · filter state strip | "All collections" default, then **the English series that currently hold product** — of 21 collapsing 220 sets — plus **Japanese** and **Unmatched** as peer entries. |
| **Filter — sets** (level 2) | Drill into a series | Multi-select sets within one series, with a search field and a selected-chip tray. Under **Japanese** this held a single "All Japanese" row until the set names landed (Q15, closed 2026-10-06) and now holds the real sets, each named in Latin script with its own script alongside. The interaction never changed — that is rule 2 holding. |
| **Product detail** | Card tap · notification tap | Full product, current stock state and freshness, and **a row per shop that has it, each carrying that shop's price and its own outbound link**. The only screen that answers *where from*, and the only screen that leaves the app. **A pushed screen, not a sheet** — see § Interaction Primitives. Its bar carries a back control and the collection the product was filed under; the product's own name sits in the body, over the prices it belongs to. Also carries **the watch controls** (§ Alerts vs Browse) and, when the product is unmatched, **the match module** (§ Expansion Matching rung 4b). |
| **Retailer handoff** | A retailer offer row on product detail, tapped by a human | Outside the app. The retailer's own page, session and basket. The app does not follow the user past this boundary. |
| **Your watched products** | A section inside Preferences (2026-10-06) | Everything this install asked to hear about, each row naming the product, whether it is in stock, in how many shops, at what price, and which kind of watch is on it. Opens the product; carries its own **Stop**. Since watching became the filter on alerts, **this list is the complete and only answer to "what will ever reach me"** — which is exactly why it had to become reachable. |
| **Match confirmation queue** | **Unreachable in v1** | Operator-only. Proposes a best-guess expansion for products that failed automated matching. The operator works it through `npm run confirm` on the command line, which is where the irreversible act belongs anyway. |
| **Set assignment picker** | Rejecting a proposed match | Reuses the level-1 → level-2 filter, in assignment mode. |
| **Preferences** | Profile button, feed header | **Permission state and the route back to it**, plus **Your watched products** (2026-10-06). Which retailers and collections are watched stays operator-level configuration; the brief defers per-user preferences until accounts exist. The watch list is not a preference in that sense — it is per-install state the user created by tapping, and the only place it can be reviewed or undone in bulk. |

**There is no navigation bar.** Operator decision, 2026-09-30: the four-item floating pill bar is cut
from v1 and the header's filter button becomes a profile button opening Preferences. The reasoning is
that three of the four slots could not be honestly filled — the magnifier never earned a destination
at all, the Watch list is a v2 feature, and the match queue is an operator tool that reads better as a
CLI than as a tab. A bar advertising four places when one exists is a worse lie than no bar.

**The Watch list arrived early, and still did not earn a tab.** It landed in v1 on 2026-10-06 because
watch-filtering made it load-bearing rather than a convenience. It is a section inside Preferences, not a
root: it is where you go to *undo* or *audit*, which is occasional, and the place you go to start watching
something is the product page. A root-level tab would advertise a destination most sessions never need.

What this costs: the Feed is the only root, and Preferences is a modal over it. Collection filtering
is reached from the filter chip, which already shows the current filter state, so it did not need a
nav slot. Nothing that a user could reach before is now unreachable.

Modal depth: the filter sheet stacks one level (series → sets) inside a single sheet. Nothing stacks
two sheets deep.

→ Composition references: [`key-feed-collections.html`](./mockups/key-feed-collections.html) (feed +
both filter levels), [`key-feed.html`](./mockups/key-feed.html) (card anatomy, superseded on IA but
canonical on card treatment), [`flow-restock-alert-2026-09-28.excalidraw`](./wireframes/flow-restock-alert-2026-09-28.excalidraw)
(six-screen primary journey).

**All three still draw the pill nav and the header filter button.** They predate the 2026-09-30
removal and have not been redrawn. They remain canonical on card anatomy, grid, collection headers
and the filter sheet; on navigation and the header button, this document wins.

## Voice and Tone

Microcopy only. Aesthetic posture lives in `DESIGN.md`.

The tone is a knowledgeable friend who checks the shops so you don't have to. Plain, specific,
never breathless — the interface is already shouting with colour, so the words do not have to.
Honest when the news is bad.

| Do | Don't |
|---|---|
| "Back in stock" · "Back 14 min ago" | "🔥 RESTOCK ALERT 🔥" |
| "Gone already." | "Error: product unavailable" |
| "This one sold out about 4 minutes after we spotted it. That happens a lot — restocks move faster than anyone can." | "Sorry! Better luck next time!" |
| "Keep watching this product." / "We'll ping you the next time it returns." | "Set up a notification rule" |
| "Everything, including unmatched products" | "All" |
| "Retailer title does not name a set" | "Uncategorised" |
| "A flat list of 220 sets cannot be scanned on a phone." | Explaining nothing and hoping the user works it out |
| "Is this correctly assigned to Chaos Rising?" | "Validate taxonomy mapping" |
| Elapsed time, always: "checked 40s ago" | Absolute timestamps the user has to subtract |

**Set names are shown in English only**, with no Portuguese secondary line. Two reasons:
English matches the physical product Portugal actually receives, and TCGdex's Portuguese
locale is Brazilian Portuguese with roughly 33 sets untranslated, so a Portuguese name would often be
both absent and wrong against the box in the collector's hands. European Portuguese does not exist in
the dataset.

`[ASSUMPTION]` Interface chrome language ("In stock", "Back in stock", "Gone already") is a **separate**
question from set-name language and has not been decided. The mocks are in English throughout.

## Component Patterns

Behavioural rules. Visual specs live in `DESIGN.md` § Components.

| Component | Use | Behavioural rules |
|---|---|---|
| **Product card** | Feed | **One tap target, one destination**: tap anywhere opens product detail. Nothing on a card leaves the app. Long-press reserved for system behaviour. Cards never animate into a new state in front of the user — a state change lands on the next feed load. **Revised 2026-10-06**: the card used to carry a second target, a CTA circle that jumped straight to the retailer. Once a card became a product that may span several shops there was no single URL behind it, and picking a default would be picking where the user spends their money. One target also means one accessibility element, which is what VoiceOver wanted anyway. |
| **Chevron affordance** | Product card | Not a control. It marks the card as tappable and is never itself a target. Drains to the gone ink out of stock, because the destination is still reachable but the purchase is not. |
| **Retailer offer row** | Product detail | **The single human-tap outbound trigger**, one per shop that stocks the product. Opens that shop's own page directly, in the system browser, with nothing prefetched, resolved early, redirected or link-previewed. On the web it is a plain anchor rather than a scripted handler, so middle-click, long-press and "open in new tab" all keep working and no JavaScript sits in the outbound path at all. A row for a shop that does **not** currently have it is rendered non-interactive — a `div` on web, `accessibilityRole="text"` on mobile — never a disabled link, so a screen reader is not offered a dead end the sighted layout withholds. |
| **Image well** | Product card, product detail | Always shows the retailer-supplied asset, contained, never cropped. Fixed height regardless of asset aspect ratio, so no card ever changes height because of an image. Never substituted with generated, stock or default imagery. Not independently tappable — the whole card is the target. |
| **Price chip** | Product card, product detail | Display only. Reflects the retailer's current listed price at last check. No price history, no comparison, no "was/now" — price tracking is explicitly out of scope. Struck through when the product is not purchasable. On a card carrying more than one shop it shows the lowest price with a quiet "from"; **"from" appears only when a second price actually sits behind it**, because on a single-shop product it would imply a cheaper one exists. |
| **Shop tag** | Product card | Display only. Not a filter, not tappable. **A count, never a name** (operator decision 2026-10-06): "In 3 shops" when the product is buyable, "At 2 shops" when it is not. It used to name the shop when exactly one stocked the product; that was removed because the feed's question is *what exists and can I get it*, and a shop name there is either noise or, once a second retailer lands, a recommendation. The count is of shops you can **buy from right now**, not shops that carry it — a product listed by three and held by one is "In 1 shop", because at the moment the number matters that is the true one. The names live on product detail, beside the prices. |
| **Collection header** | Feed | Sections the stream; does not collapse and is not a tap target in v1. Count chip reflects products currently shown under the active filter. |
| **Unmatched bucket header** | Feed tail | The one collection header that *is* a tap target: it opens the match confirmation queue for the operator. For non-operators it is inert and labelled honestly. |
| **Filter state strip** | Feed | Always visible under the header. Shows the applied filter, sort and stock toggle. Tapping any chip opens the filter sheet at the relevant level. It is the only persistent indicator that a filter is narrowing the feed. |
| **Filter sheet** | Feed | Level 1 lists the English series that hold product plus **Japanese**, which behaves as a peer row in every respect — drill in, multi-select, chip tray, apply; "All collections" is pinned first as the escape hatch and is the default. Drilling into a series pushes level 2 within the same sheet; the back button returns to level 1 preserving selections. Multi-select is within a series; selections accumulate across series into the chip tray. Dismissing without applying discards. |
| **Series row** | Filter level 1 | Tap drills into level 2 for that series. Not itself selectable — you cannot filter to "all of Scarlet & Violet" in one tap in v1; you drill in and multi-select. Series are ordered newest-first, matching the feed sort. |
| **Set row** | Filter level 2 | Tap anywhere toggles selection; the checkbox is an indicator, not the only target. Multi-select within the series. Selections survive backing out to level 1 and drilling into another series. Upcoming (unreleased) sets are selectable — the user may want to be watching before release. |
| **Set search field** | Filter level 2 | Filters the visible set rows only, within the current series. For people who already know the set name. Does **not** search products, and does not search across series. |
| **Selected-chip tray** | Filter level 2 | Shows every currently selected set across all series, above the list, so the selection is legible without scrolling. Tapping a chip's dismiss glyph deselects. |
| **Filter action bar** | Filter sheet, both levels | `Apply` commits and dismisses, carrying a live count of selected sets. `Clear` resets to "All collections" without dismissing. Persistently visible over the list, never scrolled away — the user must always be able to escape the filter. |
| **Profile button** | Feed header | Opens Preferences. Sits where the filter button was, because collection filtering already has a permanent affordance in the chip below it that also reports the current filter state. Cut from v1: the pill nav — see § Surfaces. |
| **Match confirm control** | Match confirmation queue | Tick confirms the proposal, cross rejects it. Both write a permanent alias. Cross opens the set assignment picker. A quiet **Skip for now** returns the item to the end of the queue rather than resolving it — the operator is never forced to answer an item they cannot answer. Leaving the queue entirely also costs nothing. |
| **Confidence line** | Match confirmation queue | States the basis for the proposal in plain language ("Matched on title text only — no barcode") and a three-segment meter. It exists so the operator can calibrate how hard to look before tapping the tick. A low-confidence proposal is not an error and must not be styled as one. |
| **Set assignment picker** | Match confirmation queue | The level-1 → level-2 filter reused in **single-select** assignment mode — radios, not checkboxes. Same rows, same search, same geometry; the operator does not learn a second taxonomy UI. Two things differ: the rejected guess stays visible, struck through and tagged "Rejected guess", so a mis-tap is instantly recoverable; and an **"I don't know / Leave unmatched"** escape sits permanently in the action bar as a peer to Assign, so the operator is never trapped into inventing an answer. |
| **Queue progress** | Match confirmation queue | States both numbers, always: how many products were matched automatically and never appeared here, and how many are left. A count alone reads as a backlog; the pair reads as a residue. Decrements visibly on each resolution, including when sibling listings collapse with it. |
| **Resolution confirmation** | Match confirmation queue | Understated. Confirms the alias in literal terms (`…tin colecionavel mega evolution → set: me01`), decrements the visible count, offers **Undo**, and loads the next item. No celebration. |

## State Patterns

| State | Surface | Treatment |
|---|---|---|
| **NEW** | Feed card | Yellow floods the card, red badge, "New" label. Fires an alert. |
| **BACK IN STOCK** | Feed card | Yellow frames a white card, top ribbon, elapsed-time stamp ("Back 14 min ago"). Fires an alert. |
| **IN STOCK** | Feed card | Neutral card, green dot, "In stock". No alert — this is ambient browse state, not an event. |
| **OUT OF STOCK** | Feed card | Grey card, image greyscaled, price struck, chevron drained. Visible for browsing, **never alerted on**. The card still opens: its detail page is where the "we'll tell you when it's back" story is told. |
| **Recently out of stock** | Feed, filters | A product nobody currently stocks stays in the feed, demoted, while the sell-out is recent — `[ASSUMPTION]` 14 days, chosen for the window a restock plausibly falls inside, not measured. Past that it leaves, and a collection emptied by its leaving leaves with it. This is the exception that keeps the show-only-what-has-product rule from erasing the thing the user most wants to be told about. |
| **Empty feed** (cold, no data yet) | Feed | Honest: nothing has been detected yet. Say when the watcher last ran. Do not fake cards with skeletons that imply content exists. `[ASSUMPTION]` exact copy not written. |
| **Empty filter result** | Feed under a filter | "No products in these collections right now." Offer the two real next actions: widen to All collections, or keep watching these sets. Never a dead end. |
| **Loading / pagination** | Feed | Infinite scroll. The bottom row is genuinely clipped by the device edge — that clipping *is* the affordance. No spinner at the bottom, no "load more" button, no page numbers. Cold load shows the feed chrome with the collection headers and card skeletons matching the two-up grid. (The scrim this originally described belonged to the cut pill nav; the clipping still reads without it.) |
| **Offline** | Global | Show the last cached feed with an honest staleness stamp in the screen subtitle ("updated 14 min ago" becomes the truth, not a lie). Do not block browsing. Alerts are a push-layer concern and are not the app's to fake. Tapping a retailer offer row while offline hands to the system browser, which will surface its own failure — the app does not pre-empt it, because pre-empting would mean resolving the outbound URL. |
| **Missing product image** | Feed card, product detail | **Resolved.** One fixed fallback — the Pokémon card back, held at 0.6 opacity — fills the image well. The product is never hidden and the geometry never changes. This narrows the earlier "no placeholder imagery" rule rather than reversing it: the ban was on *generated or stock* imagery standing in for a product, and it still holds. The held-back opacity is what keeps it honest: at full strength a card back is a plausible Pokémon TCG SKU, and a fallback mistakable for real stock is worse than no image. See `DESIGN.md` `{components.image-fallback}`. |
| **Sold out on arrival** | Product detail | The user tapped a live alert and the stock went before they got there. "Gone already." Then the honest explanation — it sold out about N minutes after we spotted it, that happens a lot, restocks move faster than anyone can. Then the useful reassurance: "Still watching this product. We'll ping you the next time it returns." This must never read as an app error, because it is not one and it will happen often. **A statement, not a switch, in v1** — there is no watch list and no per-product subscription; the watcher already crawls every product in the feed on every pass and the restock alert already goes out. A toggle here would imply an opt-in that does not exist, and a control that changes nothing is worse than no control. Make it a switch when the Watch list is routed. |
| **Nobody stocks it** | Product detail | Every offer row is drained and there is nothing to tap. The screen says so directly — "We'll tell you when it's back" — and then why it is still here: the sell-out is recent, it stays visible while that is true, and an alert fires the moment any shop lists it again. Same statement-not-switch rule as above. |
| **Low-confidence merge** | Product detail | Listings were folded into one product on title similarity alone, without operator confirmation (operator decision 2026-10-06: *merge aggressively, flag the guess*). The detail page says so in a note block and tells the user what to do about it — check the shop's own title on each row before buying, which is why each row carries that title when it differs. Colourless: an uncertain merge is not an error. |
| **Stale stock reading** | Product detail | Every detail view states freshness explicitly: "In stock · checked 40s ago". The app never asserts stock without saying when it last looked. |
| **Unmatched** | Feed tail | Products whose retailer title could not be mapped to an expansion. Visible and labelled honestly, never silently dropped. **Currently unfilterable** — they can only be reached by scrolling to the tail, because no collection filter can select them. **Japanese-version product does not land here**; it has its own collection and its own filter entry, because its print run is known even when its set is not. |
| **Japanese collection** | Feed, filter level 1 | A real collection, drawn like any other — not a warning, not a bucket. Present whenever any JA product is in the feed. It was undifferentiated inside until the set names landed (Q15, closed 2026-10-06); it never apologised for that and does not now congratulate itself either. Its sets lead with their Latin name, keep their own script alongside, and carry a `≈ English release` line where one is known. |
| **Set search no match** | Filter level 2 | `[ASSUMPTION]` Undesigned. The set list is finite and known, so a no-match is always a typo or a wrong-series guess; the useful response is to point back up to level 1. No copy written. |
| **Match proposed** | Match confirmation queue | Best-guess set with a tick, a cross and a confidence line. Opt-in, non-blocking. |
| **No proposal** | Match confirmation queue | Some products get no best guess at all — vision identification also failed. The queue row shows a dashed "No guess" slot and the item goes straight to the set assignment picker; there is nothing to confirm or reject. The design must survive this case, not treat it as an edge. |
| **Queue empty** | Match confirmation queue | The success state, and it should read like one: nothing left to confirm. The queue is designed to shrink to zero, and when it does the Unmatched bucket disappears from the feed tail entirely. |
| **Empty watch list** | Watch list | **Moot in v1.** The Watch list has no route (see § Surfaces), so its empty state cannot be seen. Still undefined; resolve it before the surface is routed. |
| **Notification permission denied / disabled** | Post-prompt · Preferences | **Resolved.** The app says plainly what was just lost, then leaves a permanent way back in Preferences. It does not nag, does not block, and does not re-prompt — it cannot. See § Notification Permission. |

## Interaction Primitives

- **Tap to act.** Card tap → detail. Retailer offer row tap → that shop's page. Two taps to leave the
  app, deliberately: the second one is made against a list of prices rather than against a default
  somebody else picked.
- **Infinite scroll** on the feed. Pull-to-refresh forces a re-check and updates the freshness stamp.
- **Push for destinations, sheet for choices.** Product detail is a **pushed screen, never a sheet**
  (operator decision 2026-10-06) — it is the app's second destination, carrying a back control, its
  own history entry and the collection name in its bar. A drawer would leave the feed half-visible
  behind the prices and would collapse the two destinations into one screen with a flap. The sheet
  has exactly one tenant: the collections filter, which narrows the screen you are already on rather
  than taking you somewhere else.
- **Sheet** for filtering, one level of internal push (series → sets), dismissible by grabber or close.
- **Profile button** opens Preferences as a modal over the feed. There is no nav bar to return from; the close glyph and the platform back gesture both dismiss it.
- **Banned:** carousels; auto-advancing content; any animation that moves a card while the user is
  reading it; pagination controls; modal interruptions over the feed; hover-dependent affordances;
  badge counts on the app icon for anything other than genuine unread alerts.
- **Banned, and this one is a hard product constraint:** any automated traversal of an outbound link,
  by the app or by the monitor. The full list of forbidden behaviours is in § The Retailer Boundary.

## Accessibility Floor

Behavioural. Contrast values and the currently-failing combinations live in `DESIGN.md` § Colors.

- **NEW must never depend on colour alone.** It is carried by three redundant channels: the geometry
  (full-card flood vs framed card vs neutral card), the badge, and the text label "New". Remove any one
  and the other two still land. The same rule binds BACK IN STOCK, which additionally carries the
  ribbon and the elapsed-time text.
- **VoiceOver / TalkBack announces card state as part of the card**, not as a separate element:
  "New. Pokémon TCG Pitch Black Elite Trainer Box. 49,99 euro. Toys R Us. In stock." State first,
  because state is why the card is worth hearing about.
- **The tick / cross confirmation control must be reachable and unambiguous without colour.** Resolved
  on four non-colour channels: glyph, glyph container shape, tile fill inversion, and an explicit text
  label ("Yes, correct" / "No, wrong set"). A green tick and a red cross differing only in hue is not
  acceptable, and in this system would also break the reserved-colour rule — the app's only red is the
  NEW badge. The whole match confirmation surface is deliberately colourless: yellow, red **and** the
  stock green are all excluded from it.
- **Tap targets** ≥ 44pt (iOS) / 48dp (Android). The 23px set-row checkbox and the 32px sheet buttons
  are still drawn below the floor and need their hit areas expanded beyond their visual bounds. The
  30px card CTA that used to head this list is gone — the whole card is the target now, which clears
  the floor by a wide margin. Retailer offer rows sit at a 54px minimum: they carry money and are
  tapped with a thumb.
- **Dynamic Type** honoured at every level. The mock ramp bottoms out at 8.5px and will not survive —
  see `DESIGN.md` § Typography. Card titles are 2-line clamped; at large type sizes the clamp must grow
  the card rather than truncate to nothing, and the two-up grid may need to drop to one-up.
- **Reduced Motion:** no scroll-linked effects, no state-change animation.
- **Focus traversal** follows reading order: collection header → cards left-to-right, top-to-bottom.
  The filter sheet traps focus while open and returns it to the filter chip on dismiss.
- **The stock claim and its freshness stamp are one accessibility element**, because they are one
  sentence. Read apart, "out of stock" is an assertion the screen is not entitled to make on its own.

## The Retailer Boundary

**Affiliate was dropped 2026-10-02.** This product takes no commission on any purchase, and there is no
disclosure sentence on any surface because there is nothing to disclose. What remains here is what was
never about commission in the first place.

**1. An outbound link is traversed only by a deliberate human tap.**

| Allowed | Forbidden |
|---|---|
| The user taps a retailer offer row on product detail | Prefetching the destination |
| The system browser opens the destination | Fetching a link preview, OG tags or a thumbnail from the product URL |
| | Warming the link in a background tab, webview or headless context |
| | A server-side redirect or click-through endpoint standing between the tap and the shop |
| | Auto-opening on notification tap without an explicit in-app tap |

Two reasons, both independent of money. The retailers we read are mostly small shops that never agreed to
carry our traffic, and a client that touched every product link would multiply our load on them by the
number of installs. And a service that sits in the middle of the tap learns which user went to buy what;
this one has no reason to know.

Auto-opening on a notification tap is forbidden for a third reason: an alert fires on a change the watcher
saw at some earlier moment, and § State Patterns forbids asserting stock without saying when we last
looked. A tap that jumped straight to the shop would skip the one screen that qualifies the claim.

The app hands off at the retailer boundary and stops. It does not follow the user into the basket, does
not autofill, does not touch the user's retailer session, and stores no retailer credentials. Automatic
add-to-basket is explicitly out of scope in the brief.

## Expansion Matching

Collection-grouped IA only works if retailer products can be mapped to expansions. That mapping is a
ladder, and the user-facing consequence of each rung is different.

| Rung | Method | User-facing consequence |
|---|---|---|
| 1 | **EAN / GTIN match** | Silent. Product appears under its collection. Never surfaced for confirmation. |
| 2 | **Strict title normalisation** — accent folding, lowercasing, punctuation to space, print-tag stripping, matched against multilingual aliases (en + pt + es) | Silent. Never surfaced for confirmation. |
| 3 | **Vision identification** from the product image | Enters the confirmation queue as a proposal. |
| 4 | **Operator confirmation** — tick / cross | Alias written, product moves into its collection permanently. |
| 4b | **Anyone, from the product page** — the match module on an unmatched product | Per-listing record written, product moves into the chosen collection(s) for everyone. Replaceable. |
| 5 | **Remainder** | Stays in the Unmatched bucket. Visible, honest, unfilterable. |

**Products matched confidently on rungs 1–2 are never shown for confirmation.** No busywork. The queue
exists to shrink, and anything already certain must not enter it.

**Rung 2 is not as certain as this ladder assumed.** The 2026-09-29 technical spike
(`../../../../spike/REPORT.md`) measured strict normalisation against continente.pt's live catalogue
and found **78.6%** of non-Japanese product matched — the ladder holds — but it also produced two
*confident wrong* answers out of twelve hits:

| Retailer title | Matched to | Should be |
|---|---|---|
| Glory of Team Rocket – Versão Japonesa | **Team Rocket** (2000) | Glory of Team Rocket |
| Mega Evolution Perfect Order Blister | **Mega Evolution** (a *series*) | Perfect Order (the *set*) |

A rung-2 hit presents as certain, so by the rule above it never reaches the operator. A wrong match
nobody is asked to confirm is worse than no match: it alerts the wrong watchers and silently starves
the right ones. **Rung 2 therefore needs four tie-breaks before it can be trusted to stay silent**,
applied in this order:

1. **Containment beats length.** When two candidate set names both appear and one contains the other,
   the containing name wins. (Sorting by string length is a proxy that fails here — `mega evolution`
   is one character longer than `perfect order`.)
1b. **A known set name TCGdex cannot see still wins containment.** Same rule, but the containing name
   comes from the romanised-Japanese table (`src/reference/ja-romanised.json`) rather than from the
   reference index, because it does not exist in the index. An English-language title naming
   `Glory of Team Rocket` must not resolve to the 2000-era `Team Rocket`, and no reasoning over the
   English index can know that — the longer name is not in it. Rung 0 catches every case measured so
   far, since every observed Japanese SKU carried a `Versão Japonesa` marker; this is the guard for
   the retailer that omits it. toysrus.pt's titles are entirely unsampled.
2. **A set beats a series.** When a title yields both, the set is the answer.
3. **A specific set beats its own series' eponymous set.** *Discovered during implementation,
   2026-09-30, not during design.* TCGdex names the opening set of a series after the series —
   **10 of 21 English series do this** — so "Mega Evolution Perfect Order Blister" yields two real
   sets, `me01` (Mega Evolution) and `me03` (Perfect Order), both in series `me`. Tie-break 2 cannot
   help: neither candidate is a series. The title is naming the series for context and the set for
   identity, so the specific set wins. Without this rule, tie-break 2 as written would have resolved
   the second false positive to the wrong set rather than to no set.

Where the tie-breaks disagree or none resolves cleanly, the match is **not** confident and belongs on
rung 3.

Naming a series that has no set of the same name — Base, Gym, Neo, EX, POP, McDonald's Collection and
four others, **10 of 21** — names no set at all. The result is Unmatched with the series carried as a
hint, because the IA groups by set and a series is not one.

**Rung 2 cannot see Japanese-version product at all**, and that is **46% of continente.pt's live
catalogue** (12 of 26 SKUs). Those titles name their set correctly in romanised English — Mega Brave,
Night Wanderer, Cyber Judge — but TCGdex publishes those sets only under its `ja` locale in Japanese
script, in a separate ID space that does not join to `en`. This is a reference-data gap, not a
matching failure, and no amount of normalisation closes it. Until architecture supplies romanised
Japanese set names, nearly half the catalogue would fall to rung 5 and the Unmatched bucket would be
the largest group in the app — precisely the failure mode Q8 below anticipated.

**That is not what happens, because print run is classified before the set is.** See the next section.

### Rung 4b — the match module, and why anyone may use it

**Operator decision, 2026-10-06.** Every unmatched product page carries a module that asks the reader what
is in the box. **Any user may answer, and the answer applies to everyone** from the next crawl.

> **Do you know what's in this?**
> Nothing in the shop's title names a set, so we couldn't file it. If you know the box, say which set it
> holds — or every set, if it mixes packs. Your answer files it for everyone.

**Why ask the user at all.** Rung 5 is a dead end by construction: the title names no set we know, so no
further normalisation will ever reach it. The only reliable reader of what is actually inside is someone
holding the box or looking at its photograph. The product page is where that person already is.

**Why the answer is global.** The alternative — a private, per-device filing — means every user separately
solves the same puzzle, and the Unmatched bucket never shrinks. The point of the bucket is to empty.

**Why that is safe, and why it is not an alias.** Rung 4's aliases key on a *normalised title fragment*,
are permanent, and catch every future title containing that fragment — correct for an operator working the
queue with the whole catalogue in view, far too broad for a tap on one product page. A 4b record is keyed
to the **listing** (`retailer:sku`), and the newest record for a listing is the one in force. A wrong answer
is one tap from being corrected by the next person, which is what makes opening it to everyone defensible.
It sits **below** the alias, because the operator had more context; **above** every title rung, because the
person tapping is looking at the box and the title rungs have already failed.

**Several sets, deliberately.** The products that reach rung 5 are disproportionately the ones carrying
packs from more than one set — that is often *why* their titles name no single set. A filed product appears
under **every** set chosen. One of them, the first picked, is the set it is *filed* under and supplies its
new key; the rest are additional shelves it also sits on.

**Guard rails, all of them server-side.** The print run is read off the retailer's own title and never taken
from the caller, because the same id names a different set in the `en` and `ja` indexes. The listing must
already exist in the snapshot. Set ids are checked against the index for that print run. A product may be
filed under at most six sets — the endpoint is open to anyone, and without a cap one request could place one
product into every section of the feed.

**Filing renames the product, and the UI has to survive that.** An unmatched product is keyed by its listing;
once filed its key becomes `printRun:setId:format`. The screen the user is standing on is therefore addressed
by a key that is about to stop existing. The endpoint returns the new key and both clients *replace* rather
than push — the old address is gone, and leaving it in the back stack would be leaving a 404 behind.

**The picker offers every set in the index, not the matchable ones.** Matching applies a minimum-length guard
to set names that hides 174 of 186 Japanese sets. That guard is a rule about what may be inferred silently
from a title; applying it to a human-facing list would hide almost every correct answer from the one person
able to give it. Japanese sets lead with their romanised name where one is known and keep their own script
alongside — カタカナ is unsearchable on a Portuguese keyboard, and a reader who cannot read it needs a handle.

**One thing the index itself no longer holds: sets that exist only in a game client.** TCGdex's `tcgp`
series is Pokémon TCG Pocket — 15 sets, no sealed product, nothing a Portuguese shop can put on a shelf.
They are dropped when the index is built, so the matcher, the picker, the operator queue and the collection
filter all stop seeing them at once; every one of those asks a question about a physical box, and a digital
set is not a wrong answer to it so much as a category error. Dating made this worse than it sounds: the
Pocket sets are recent, the picker sorts newest first, and four of them were sitting in the twelve options
offered before any search was typed. Since a filing applies for everyone, one person picking `Genetic Apex`
for a real box would have been wrong for every other reader too.

### Japanese-version product is its own collection

**Operator decision, 2026-09-30.** Japanese-version product gets **its own top-level collection and its
own level-1 filter entry**, sitting alongside the 21 English series rather than nested under them. It is
not Unmatched, and it never was: the app knows exactly what these products are, it just cannot yet name
the set.

This is honest on its own terms, independent of the reference-data gap. JP and EN print runs are
different products — different release calendars, different restock behaviour, different prices — and
collectors already treat them as separate. A collector chasing English Pitch Black does not want
Japanese boosters in that section, and vice versa.

**Print run is classified before the set is, and independently of it.** A new rung sits above the whole
ladder:

| Rung | Method | User-facing consequence |
|---|---|---|
| **0** | **Print-run classification** from the title marker (`Versão Japonesa` and equivalents) | Sets the product's print run to JA. Silent. Happens before any set matching is attempted. |

A JA product that then fails rungs 1–4 lands in **Japanese**, not Unmatched.

Replayed against continente.pt's 26 live SKUs, this is the feed the user actually gets:

| Section | Items |
|---|---|
| Japanese | 12 |
| Pitch Black | 5 |
| Chaos Rising | 4 |
| **Unmatched** | **3** |
| Perfect Order | 2 |

**Unmatched falls from 46% to 12%** — back to the short tail it was designed as, without inventing a
single name the app does not know. Rung 0 also quietly kills one of the two false positives above:
`Glory of Team Rocket – Versão Japonesa` is routed on its print run before substring matching ever
sees it, so it can no longer be mistaken for the 2000-era `Team Rocket`. Classifying the thing you
*can* know first turns out to protect the thing you cannot.

(The spike measured a sixth section, `Mega Evolution`, holding the surviving false positive — a
Perfect Order blister filed under its series. Tie-break 3 moves it to `Perfect Order`, making that
section 2 and the sixth section disappear. The table above is the implemented result, verified
against these same 26 SKUs in `test/matching.test.ts`.)

#### The foundation this has to leave for later

Grouping JP product today is the interim answer. Naming its sets is the real one, and the shape chosen
now decides whether that later work is a data drop or a rewrite. Four rules make it a data drop:

1. **Print run is an attribute of the product, not a bucket it lives in.** Every product carries a print
   run (`EN` / `JA`) *and*, separately, a nullable set. The Japanese collection is a **view over
   products where print run is JA**, not a container they were filed into. When JP set names arrive,
   nothing moves — the set field simply stops being null.
2. **Japanese is series-shaped, not bucket-shaped.** In the filter it behaves like any other level-1
   row: tap it, drill into level 2. Today level 2 holds a single "All Japanese" row `[ASSUMPTION]`;
   later it holds the real JP sets. The interaction, the chip tray, the multi-select and the apply bar
   are identical either way, so **no filter behaviour changes when the data lands** — only the contents
   of one list.
3. **The alias table must accept Japanese set ids from the start.** TCGdex's `ja` locale uses a separate
   ID space (`M1S`, `M1L`, `M4` — only 4 of 186 overlap `en`), so an alias is a pair of *print run plus
   set id*, never a bare set id. Getting this wrong now means rebuilding the alias table later, and
   aliases are permanent by design.
4. **The Japanese collection header must not read as a failure.** It is a real collection with a real
   name, drawn like Pitch Black or Chaos Rising — **not** with the Unmatched bucket's dashed warning
   chip. Nothing about it should suggest the app is coping. `[ASSUMPTION]` Whether it carries a quiet
   secondary line acknowledging that sets are not yet broken out is open; it should not apologise.

**Q15 is closed. The source is us** (operator decision 2026-10-06). There is no dataset to buy or
fetch: TCGdex has no romanised names in any locale and keeps `en` and `ja` in disjoint id namespaces
with no link field; pokemontcg.io has no Japanese sets at all; Limitless TCG is the only place
carrying an explicit per-card JP↔EN mapping and it has no API and no licence covering a scrape, so
nothing was taken from it. `src/reference/ja-romanised.json` is hand-maintained, holds exactly the
twelve Japanese sets the crawler has actually seen, and grows a row when a new one appears — roughly
six a year. That is the whole cost, and it buys a table we can be certain of.

**Three names, three different strengths, and the UI has to keep them apart.**

| Field | Claim | How it is drawn |
| --- | --- | --- |
| `label` | The set's own name, from TCGdex. Fact. | Kept alongside the Latin name at 10.5px, muted. Never dropped — it is what the packaging says. |
| `latinName` | How that same name is written in Latin script: **Abyss Eye** for アビスアイ. It renames nothing, it transliterates. | **Leads.** Section header, product title, detail bar, the Set row. |
| `englishName` | A **different set** — the English release this one fed into. | Its own line, lower case, **always behind a `≈`**, and labelled "roughly, in English" where there is room. Never the section's name, never the product's title. |

The `≈` is load-bearing. The mapping is many-to-one and lossy — Mega Brave and Mega Symphonia both
became Mega Evolution, Japanese sets get split and reprinted across several English ones, and some
have no counterpart at all, in which case the line is simply not drawn. It orients a reader who
follows the English releases; it never identifies the box.

**Nothing moves on the strength of it.** A Japanese set keeps its own collection and its own JA set
id (operator decision 2026-10-06). `src/matching/` may not read `setId` or `enSetId` from that file,
and no Japanese product is ever filed into an English collection — that would merge two genuinely
different products, which is the one thing rule 1 exists to prevent. A wrong row here mislabels a
section; a wrong row in the matching table would mis-file a product permanently, since aliases have
no migration path. The guards are built to that asymmetry: a row whose Japanese name no longer
matches the reference snapshot is **dropped entirely**, while a stale English id drops **only the
`≈` line** and leaves the transliteration beside it standing.

**The Unmatched bucket is a shrinking operator queue, not a dumping ground.** Its count chip is drawn as
a dashed warning, not a neutral count, because a growing number there means the IA is failing.

Confirmations and corrections both persist as **permanent aliases** (retailer title fragment → set id),
so the same product never needs fixing twice and sibling listings resolve automatically.

**The queue must never block, modal over, or interrupt the alert-to-buy path.** It is calm and opt-in.
A restock alert arriving while the operator is in the queue wins; a confirmation prompt never appears
over a live restock. The queue is **reached, never pushed** — there is no prompt, no badge nag, and no
first-run funnel into it.

**The queue must look finite and shrinking**, because that is the honest claim being made about it. It
states both numbers: how many were matched automatically and never appeared here, and how many are left.
Rendered as [`key-match-confirmation.html`](./mockups/key-match-confirmation.html).

`[ASSUMPTION]` **v1 restricts confirmation to the operator only.** Wrong crowd answers would corrupt the
alias table permanently. Opening it to all users requires a trust or consensus model and is deferred.

`[ASSUMPTION]` Fuzzy matching is deliberately excluded from the ladder — the prior art found during
research rejects it in favour of strict normalisation plus curated aliases. What happens when a curated
alias later conflicts with an improved automatic match is undefined.

## Alerts vs Browse

These are two different populations of product and the distinction reconciles a conflict with the brief.

| | Alerts | Browse feed |
|---|---|---|
| **Includes** | Purchasable items only — NEW and BACK IN STOCK | The full catalogue, including out-of-stock |
| **Out-of-stock** | Never fires | Shown as grey cards, demoted but present |
| **Rationale** | An alert you cannot act on is noise, and noise trains people to ignore alerts | A collector browsing wants to know the thing exists and is worth watching for |

The brief originally said "only purchasable items count; out-of-stock listings generate nothing". That
remains true of **alerts**; the browse surface is broader. The brief's Solution and Scope sections were
updated on 2026-09-28 to carry the distinction.

### Watching is the filter on alerts (operator decision 2026-10-06)

The table above says *which products can produce an alert*. It does not say *who hears it*, and until now
the answer was everybody: every restock went to every registered handset. That is reversed.

**Silence is the default. You are told about the products you watched, and nothing else.**

| | Before | Now |
|---|---|---|
| **Who gets a restock alert** | Every device with notifications on | Only devices watching that product |
| **Default for a new install** | Everything | Nothing |
| **How you start hearing about something** | Nothing to do | Press **Watch** on its product page |

The reasoning is the same one that governs the loud palette. The feed holds 26 products today and will hold
hundreds; an alert stream that covers all of them is a stream nobody reads, and an unread alert stream makes
the one restock that mattered indistinguishable from the fifty that did not. Scarcity is what gives the alert
its force, and the only person who knows which products are scarce *to them* is the user.

The cost is honest and worth naming: **a user who watches nothing gets nothing**, including the first restock
they would have been delighted to hear about. Every surface that could imply otherwise was corrected rather
than left to drift — see *Notification Permission* below, and the out-of-stock note on the product page,
which now points at the button instead of promising an alert outright.

**Two kinds of watch, and they are a containment rather than a pair.**

| Kind | Label | Fires on | Offered |
|---|---|---|---|
| `updates` | **Watch** | A new shop listing it, a price change, a restock | Always |
| `restock` | **Notify when available** | The first time any shop has it, once | Only while the product is out of stock |

`updates` already includes the restock, so the second control is not an extra thing to also want — it is the
smaller question, *only tell me when it exists*. Hence two targets rather than two checkboxes, at most one
lit at a time, and the quiet one drawn only when the product is gone: offered on something purchasable right
now it would be asking about a state that is not happening.

**A watch belongs to an install, not to a person.** The key is 128 random bits minted on first use and kept
on the device — no account, no email, no name. The server stores the watch list against it and nothing else,
and it travels in a header rather than a URL so it stays out of the request log. See `mobile/src/device.ts`.

### The hole in that rule, and the one alert outside it (operator decision 2026-10-26)

"You are told about the products you watched" assumes every alert concerns a product you *could have*
watched. There is exactly one that does not: **the first time a shop lists something at all.**

This was not theoretical. On 2026-10-26 a discovery pass found ten new listings in a single sweep — the
30th-anniversary line, an Elite Trainer Box at €79.99 among them — and sent nothing to anyone. Two
independent gates each rejected it, and both were behaving as designed:

| Gate | Why it refused |
|---|---|
| `isAlertable` in `changes.ts` | A `new-listing` is alertable only when `purchasable`, and every anniversary page went up sold out |
| the watch join in `dispatch.ts` | Nobody can have watched a box that has never been listed |

So first sightings get their own subscription, and it is deliberately **not** a watch:

| | A watch | New in shops |
|---|---|---|
| Names | one product | no product — the event is that a product appeared |
| Stored in | `watches.json`, keyed `printRun:setId:formatId` | the install's row in `devices.json` |
| Default | off | off |

**Silence is still the default.** This is not a repeal of the 2026-10-06 decision, it is the completion of
it: the rule said *you hear what you asked for*, and this adds a thing you can ask for that the watch
vocabulary could not express. A user who turns nothing on still hears nothing.

**It is the one alert that fires for things you cannot buy.** Every other notification here states stock as
fact because the reader can act on it. A launch page is usually sold out on the day it appears, and knowing
it exists is precisely the value — that is the difference between watching a box and finding out it exists.
So the banner says which it is: *"not in stock yet"* for a single arrival, and a buyable count for a batch.

**One message per launch, not one per product.** Ten banners for one event is the exact failure these rules
exist to prevent, and a reader who silences the app after the first launch will miss the next one. A batch
reads *"10 new at Continente · None in stock yet. Open to watch them before they land."* and lands on the
feed rather than on one arbitrarily chosen box — the same reason a merged product card carries no URL.

**It hangs off the push registration**, so the server answers `409` rather than `404` while an install has
no token: the install is real, it simply has nowhere to deliver yet. Preferences hides the toggle until then
rather than offering a switch the server would refuse.

### An alert you cannot send if you never looked (2026-10-26, same day, after a correction)

The account above was initially written as *"the anniversary pages went up sold out"*. **That was wrong,
and the operator corrected it: those products were online and buyable, and the app did not notice.**

The distinction matters because it moves the fault. Nothing was wrong with what the app does when it sees a
change — the failure was upstream of that, and no alerting rule could have reached it:

| Layer | Status |
|---|---|
| Alert rules | Would have fired, had an event existed |
| Change detection | Never ran — nothing was compared |
| **The crawl** | **Had not run for 25 days** |

And underneath that, a second, permanent version of the same fault: **discovery ran on a six-hour timer.**
Even with the loop running perfectly, a product could be listed, sell out and vanish inside one interval.
For a line that sells out in minutes, a six-hour sweep is not a monitor.

`src/ingest/continente.ts` stated the assumption plainly — *"nothing about a new listing is urgent enough
to pay that every ten minutes"* — and that assumption was the defect. It was defensible on cost: discovery
means ~17 MB of sitemap children.

**The fix is to make the question cheap, not to ask the expensive one more often.** Continente's sitemap
index is 3.4 KB and carries `lastmod`. The loop now reads that every cycle and discovers when it moves; the
six-hour timer survives only as a floor, for a retailer that cannot answer and for the case where a stamp
goes stale. Discovery is now both **faster and cheaper** than it was.

**What this still cannot promise.** Detection is bounded by how often *continente* regenerates its sitemap,
not by how often we read it. The one stamp observed was `16:00:03`, exactly on the hour, which suggests
hourly — but that is a single sample, not a measurement. Going faster would mean crawling category pages,
and `robots.txt` disallows every parameter that would need (`cgid`, `srule`, `prefn`/`prefv`, `start=`).
So "right away" means *within a sitemap regeneration*, and the honest number is not yet known.

## Notification Permission

Push is the product. A user with notifications off owns a manual browse tool and does not know it. This
section exists so that never happens silently.

**The prompt is not primed.** The OS permission dialog is shown on its own, at first launch, with no
explanatory screen before it. Deliberate: a priming screen is a second thing to design, build and get
right, and the operator's position is that a denial is recoverable rather than fatal. Reconsider if real
denial rates turn out high.

**On denial, say what was just lost — once.** A sheet, immediately, in plain language:

> **You won't hear about restocks.**
> Pokémon stock in Portugal sells out in minutes. Without notifications you'll only see a restock if you
> happen to open the app while it's still there.
> You can turn notifications on any time in your profile.
>
> `[Open Settings]`  `[Not now]`

It appears once, at the moment of denial, and never again as an interruption. No repeat prompt on later
launches, no nag banner over the feed, no modal on top of a live restock — the same rule that governs the
match queue. "Not now" is a real answer and the app must accept it.

**Then leave one permanent way back.** Preferences carries a row showing the true current state
and a deep link out to the OS:

| Permission state | Row |
|---|---|
| **Granted** | "Notifications on · you'll hear about the products you've watched, and nothing else." Quiet, confirmatory, no action. |
| **Denied** | "Notifications off · watching a product won't reach you." Plus an **Open Settings** action. |
| **Not yet asked** | "Turn on notifications", noting that they only ever arrive for watched products. Only reachable if the first-launch prompt was never shown. |

These rows said "you'll hear about restocks" until 2026-10-06. Watch-filtering made that false in the one
direction that matters — permission is now *necessary but not sufficient*, and a granted row that implies
the job is done would send a user away believing they are covered when nothing is watched. Permission is the
channel; the watch is the subscription. Every row now says both parts.

**The app cannot re-prompt, and the copy must not pretend otherwise.** On iOS the authorization dialog is
shown once per install; on Android, `POST_NOTIFICATIONS` becomes permanently denied after the user declines
twice. After that the only route is the OS settings app. So the action is **Open Settings**, which deep-links
to the app's own notification settings page — never "Allow notifications", which would be a button that
cannot do what it says.

**Re-check on every foreground.** The user changes the setting outside the app, so permission state is read
on app resume, not cached at launch. Granting in Settings and swiping back must show the granted row
immediately, with no restart and no stale "off" state.

**One honest note elsewhere.** The Watch list is the one other surface that makes the promise out loud
("we'll ping you the next time it returns"). With permission denied it carries a single inline line —
`We can't ping you — notifications are off. Turn them on` — because a surface that promises a ping it
cannot deliver is a lie, not a degraded state. `[ASSUMPTION]` This is the one addition beyond the operator's
brief for this flow; cut it if the Watch list should stay silent.

Nothing here uses `{colors.alert-loud-surface}` or `{colors.alert-badge}`. Those belong to restocks. A
permission state is not an emergency, and borrowing the alert colours to say so would devalue the thing the
whole palette is protecting.

## Responsive & Platform

| Surface | Behaviour |
|---|---|
| **iOS** | Primary. Reference frame in the mocks is 390 × 844 pt. |
| **Android** | Second surface, same spine. No iOS-only idioms in the spine: no swipe-back-from-edge as the only back affordance, no iOS-specific sheet detents as load-bearing behaviour, no reliance on the home indicator area. |
| **Small phones** | Two-up grid holds. At the largest Dynamic Type settings the grid may need to drop to one-up — undecided, see Open Questions. |
| **Tablet / large screens** | Out of scope. Not designed, not committed. |
| **Notifications, both platforms** | **Stock OS presentation. No custom notification UI on either platform.** See below. |

### Notifications use the native presentation

The alert is a plain system notification on iOS and on Android. No custom notification layout, no
iOS Notification Content Extension, no Android custom `RemoteViews`, no branded notification surface.

This is a delivery decision, not an aesthetic one, and it follows directly from why native was chosen
at all. A stock notification is the one rendering path the OS never degrades: it survives Low Power
Mode, Focus summaries, Doze, Android's per-OEM notification rewriting, and the lock screen of every
device the app will ever run on. A custom notification layout adds a rendering step that can fail
quietly on exactly the devices the operator is furthest from — and a notification that fails to render
is a missed restock, which is the only failure this product cannot absorb.

Consequences the app owns:

| Element | Rule |
|---|---|
| **Title** | Carries the state and the product. The state word comes first, because truncation eats the tail. |
| **Body** | Retailer, price, and buyability, in that order. |
| **Large image / attachment** | The retailer's product image when one exists, using the platform's standard attachment slot. `{components.image-fallback}` is **not** attached — a card back in the notification tray carries no information and costs a download. Where there is no product image, the notification ships without one. |
| **Grouping** | Group by retailer so a multi-product restock collapses into one stack rather than burying the lock screen. |
| **Category / channel** | One high-importance channel for restock alerts on Android; a matching interruption level on iOS. Housekeeping (match queue) never shares it. |
| **Tap target** | Opens Product detail, never the bare feed, so the buy path starts at the item that fired. |

Everything visual beyond that — font, corner radius, colour, spacing — belongs to the OS. `DESIGN.md`
tokens do not apply inside the notification, and must not be reimplemented there.

There is no web surface in this spine. The brief mentions "a web app and a mobile experience"; UX resolved
the mobile question to native and left the web surface undesigned.

## Inspiration & Anti-patterns

- **Lifted from [import 001](./imports/ui-reference-001-notes.md)** — the entire calm base. Light, airy,
  low density, generous whitespace, large radii, a single near-black accent, hierarchy by weight
  rather than colour, the understated price container. This is a browse-and-shop aesthetic and that is
  deliberate: most of the time this app is a browse surface. Two things were lifted from the reference
  and have since been cut: the floating pill nav — v1 has one root, and a bar was the reference's shape,
  not this product's need — and the circular add-to-cart CTA on each card, which assumed what the
  reference could assume and this app cannot: that a card maps to exactly one place to buy.
- **Rejected from import 001 — decorative per-product pastel tints.** Tint now encodes state. The whole
  product turns on one card being visibly different from its neighbours; decorating every card destroys
  that. This is the single largest departure from the reference.
- **Rejected — the Discord-firehose restock services.** They surface restocks at retailers a Portuguese
  collector cannot usefully buy from. The volume is the product, and the effect is that users learn to
  ignore alerts. Every alert this app sends has to be worth the interruption, which is why alerts are
  purchasable-only and why the calm base stays boring.
- **Rejected — automatic add-to-basket and anything driving a user's retailer session.** Out of scope in
  the brief: prohibited by most retailer terms, risks the buyer's own account, and is exactly the
  behaviour bot mitigation targets.
- **Rejected — a flat 220-item collection list.** Unusable on a phone. Hence the two-level series → set
  filter.

## Key Flows

The primary journey exists as a six-screen wireframe:
[`flow-restock-alert-2026-09-28.excalidraw`](./wireframes/flow-restock-alert-2026-09-28.excalidraw).
Flow 1 mirrors its beats.

### Flow 1 — Restock alert to purchase (Gonçalo, mid-session at the gym, phone in a locker)

1. Gonçalo is between exercises. His phone is in a locker across the room. It buzzes.
2. **Lock screen.** The banner carries everything he needs before he touches anything:
   *Toys R Us · Pokémon 151 Booster Bundle · 24,99 EUR · IN STOCK · tap to buy.* He can decide whether
   this is worth crossing the room for from six feet away.
3. He crosses the room, unlocks, taps the notification. The app opens on the **Feed**.
4. The feed is what it always is — calm. Neutral white cards, small green dots, understated prices.
   Two-up, quiet, nothing competing.
5. **Climax:** one card is on fire. Brand yellow `{colors.alert-loud-surface}` floods the whole tile,
   the red `{colors.alert-badge}` badge reads "New", and every other card on screen has stayed exactly
   as calm as it was. He does not read the feed; the feed points at itself. He knows *which* item
   before he knows anything else. This moment is the entire reason the product exists — everything
   before it is setup and everything after is follow-through.
6. He taps the card. **Product detail** opens: the retailer-supplied image, the title,
   *In stock · checked 40s ago*, and under **Where to buy** a row per shop — Toys R Us at 24,99 EUR,
   Continente at 26,49 EUR, both with the price on screen before either is tapped. The freshness stamp
   is in the same glance as the prices, because 40 seconds is what makes them worth acting on and three
   hours would not be. Neither row is styled as the one to pick; the app shows him where, he picks.
7. He taps the **Toys R Us** row. This is the deliberate human tap — the first and only moment anything
   traverses the outbound link, and the first moment the app knows which shop he chose.
8. The system browser opens the retailer's product page. Adicionar ao carrinho. The app has handed off
   and does not follow him any further: the basket is the retailer's, the session is the retailer's.

**Failure path — sold out on arrival.** Between the alert and the tap, the stock goes. Product detail
renders the sold-out state instead: *Gone already.* Then the honest explanation — it sold out about four
minutes after we spotted it, that happens a lot, restocks move faster than anyone can. Then the next
useful reassurance: *Still watching this product. We'll ping you the next time it returns.* A statement,
not a switch — see the **Sold out on arrival** row in § State Patterns for why there is nothing to tap
here in v1. This will happen often. It must never read as a bug, an error or an apology, because the
app did its job — it was the market that moved.

**Failure path — offline at the gym.** The feed renders from cache with an honest staleness stamp and the
retailer offer rows still hand off to the system browser — see the **Offline** row in § State Patterns.

### Flow 2 — Calm browse and filter (Gonçalo, Sunday afternoon at home, no alert)

1. He opens the app out of curiosity. No notification prompted this.
2. The **Feed** is in its normal state: neutral cards, two-up, sectioned by collection, newest release
   first. Pitch Black at the top, then Chaos Rising. Some cards are grey and struck through — products
   he could buy if they came back. He scrolls; the stream never ends and never asks him to press anything.
3. He only cares about Mega Evolution. He taps the filter button in the header.
4. **Filter level 1.** "All collections" is pinned at the top with a tick. Below it, 21 series with
   set counts — not 220 rows, 21. Mega Evolution is first and tagged "Current".
5. He taps through to **level 2**. Eight sets in the series, newest first, each with its release date.
   He ticks Pitch Black and Chaos Rising; both appear in the chip tray at the top so he can see his
   selection without scrolling back.
6. **Apply · 2 sets.**
7. **Climax:** the feed comes back as *his* feed. Two collection sections, everything else gone, and the
   filter strip at the top says so plainly — he is never confused about why the feed looks thin. The
   220-set catalogue has become the two boxes he is actually chasing, in five taps.
8. He scrolls to the bottom and finds **Unmatched — 7 items**, labelled "Retailer title does not name a
   set". Nothing has been hidden from him; the app is honest that it could not place seven products.

**Empty result path.** If neither set has stock, the feed shows "No products in these collections right
now" with two real actions: widen to All collections, or keep watching these sets. Never a dead end.

### Flow 3 — Match confirmation (Gonçalo as operator, evening, deliberately doing housekeeping)

Rendered as [`key-match-confirmation.html`](./mockups/key-match-confirmation.html).

1. He is scrolling the feed with no particular purpose and reaches the **Unmatched** bucket at the tail.
   The count chip is dashed, not neutral — it reads as a queue, not a category. Seven items.
2. He taps the header. The **match confirmation queue** opens. Nothing interrupted him to get here; he
   chose to come.
3. First item: *"Pokémon TCG Tin Colecionável"*, Continente, 24,99 EUR. The title names no expansion at
   all. Automated matching failed on EAN and on strict title normalisation; vision identification read
   the packaging and proposes a set.
4. The app asks plainly: **"Is this correctly assigned to Chaos Rising?"** Tick and cross. Both are
   labelled, both are distinguishable without colour.
5. He taps the tick. The alias is written permanently. The product moves out of Unmatched and into
   Chaos Rising, and so does every sibling listing sharing that title fragment. Count drops to six —
   actually to four, because two siblings resolved with it.
6. Next item: *"Pokémon Cartas Blister 3 Booster Sortido"*, proposed as Pitch Black. It is wrong. He taps
   the cross.
7. The **set assignment picker** opens — the same two-level series → set list he already knows from
   filtering, in assignment mode. He picks Perfect Order. That correction persists as an alias too.
8. **Climax:** he does one more and the queue is empty. The Unmatched bucket disappears from the tail of
   the feed entirely. The thing the product was quietly failing at is now something he fixed in ninety
   seconds, and it will never ask him about those products again.

**Non-blocking guarantee.** A restock alert arriving mid-queue is not suppressed and the queue is not
modal over it. He can leave at any point; leaving is skipping and costs nothing. Products matched
confidently on the first pass never enter this queue, so the seven items are genuinely the only seven
that needed a human.

`[ASSUMPTION]` For a non-operator user in v1, the Unmatched header is inert and this flow does not exist.

## Open Questions

**No blockers remain.** The list below is open work, not gating work.

| # | Question | Why it matters | Status |
|---|---|---|---|
| 1 | ~~The notification-permission-denied experience is undesigned.~~ | **Resolved 2026-09-29.** See § Notification Permission. Two things deliberately *not* done, either of which may want revisiting: the OS prompt is **not primed** with an explanatory screen, and there is **no email or alternative delivery fallback** for a denied user (that remains Q13). | Closed |
| 2 | **The no-image fallback is Pokémon's card-back artwork.** Operator override, 2026-09-29. | Design risk mitigated at 0.6 opacity; rights risk accepted, not solved. Full reasoning in `DESIGN.md` Open Question 11. | Accepted risk |
| 3 | ~~**Retailer product titles are assumed to name the expansion.**~~ | **Measured 2026-09-29** against continente.pt's live catalogue (`../../../../spike/REPORT.md`). Titles do name the expansion, and the URL slug is a faithful proxy for the real title (0 drift in 26 of 26). Strict normalisation matched **11 of 14** non-Japanese products — **78.6%**, clearing the 60–70% floor. **The set-grouped IA survives.** toysrus.pt remains unsampled because it could not be reached at all. | Confirmed |
| 4 | ~~**Who may confirm matches beyond the operator?** v1 assumes operator-only, since wrong crowd answers corrupt the alias table permanently.~~ | **Answered 2026-10-06: anyone, and it applies for everyone** — but only on a *new* rung, not on the alias table. The premise held: crowd answers would indeed corrupt aliases permanently, so rung 4b does not write one. It writes a per-listing, last-write-wins record that the next person can replace, which removes the need for the trust or consensus model this question was waiting on — the correction mechanism *is* the trust model. The operator's alias still outranks it. See § Expansion Matching rung 4b. | Closed |
| 5 | **The original import-001 reference image is still not on disk.** `imports/` holds extracted notes only. | The notes are one reading of the asset; ambiguities cannot be checked against the source. | Open |
| 6 | ~~**The pill nav has one unearned slot left.**~~ | **Resolved 2026-09-30 by removal.** The bar is cut from v1 rather than reduced: of its four slots the magnifier never earned a destination, the Watch list is v2, and the match queue is an operator CLI. One real destination does not need a bar. The header's filter button becomes a profile button opening Preferences. See § Surfaces. Revisit when a second root surface exists. | Closed |
| 7 | **Interface chrome language is undecided.** Set names are resolved to English; "In stock", "Back in stock", "Gone already" are a separate question and the mocks are English throughout. | The audience is Portuguese collectors buying predominantly English-language product. | Open |
| 8 | **Unmatched products are unfilterable.** No collection filter can select them; they are reachable only by scrolling to the tail. | **De-escalated 2026-09-29**, same day it was escalated. Japanese-version product — 46% of the measured live catalogue — was briefly going to land here; the operator's decision to give it its own collection moves 11 of 26 live SKUs out, and Unmatched returns to being the short tail it was designed as. The underlying question stands: a group nobody can filter to is still a dead end, it is just a small one again. | Open |
| 9 | **Alias conflict resolution is undefined.** What happens when a hand-written alias later disagrees with an improved automatic match. | The alias table is permanent and the matcher will improve. | Open |
| 10 | ~~**Notification settings content is undesigned.**~~ | **Resolved 2026-09-30.** Scoped by the operator to permission state and the route back to the OS, and nothing else — no retailer toggles and no per-collection alert picker, because both remain operator-level configuration until accounts exist. The surface is now **Preferences**; a footnote states plainly that retailers and collections are operator-configured, so the absence is disclosed rather than merely empty. | Closed |
| 11 | **Tap targets in the mock are below the accessibility floor** — 30px CTA, 23px checkbox, 32px sheet buttons against a 44pt / 48dp minimum. | **Mitigated 2026-09-30 by hitSlop; partly dissolved 2026-10-06.** The card CTA is gone — the whole card is the target now, and the retailer offer rows that replaced it sit at 54px, so the worst offender resolved itself as a side effect of the product-first model rather than by a mitigation. The 38px profile button keeps its hitSlop to 44. Still **open** for the 23px set-row checkbox and the 32px sheet buttons, where the hit area is still invisibly larger than the paint. | Open |
| 12 | **Whether the two-up grid survives the largest Dynamic Type settings**, or must drop to one-up. | One-up would weaken the side-by-side contrast that makes a loud card readable against a calm one. | Open |
| 13 | **Alert delivery beyond push is unresolved.** The brief assumes push plus email fallback, with Discord and Telegram deferred. No email or fallback experience has been designed. | Push reliability is the product's core promise; the fallback path is undesigned. | Open |
| 14 | ~~**The empty watch list has no treatment.**~~ | **Returned and resolved 2026-10-06**, exactly as predicted — the surface got routed, as a section inside Preferences, and the empty state became reachable the same day. It is now the *common* state rather than an edge case, because watch-filtering makes empty the default for every new install, and an empty list there means "nothing will ever reach you". So it is not drawn as a shrug: it names what is missing and points at the product page, which is the only place a watch can be started. | Closed |
| 15 | **Japanese-version product has no set name the app can read.** It is **46% of continente.pt's live catalogue** — 12 of 26 SKUs. The titles are correct and romanised (Mega Brave, Night Wanderer, Cyber Judge); TCGdex simply has no romanised Japanese set names, and its `ja` locale uses a separate ID space (only 4 of 186 ids appear in `en`). | **The IA half is decided** (operator, 2026-09-29): JP is its own top-level collection and filter entry, print run is classified before set, and § Expansion Matching fixes the four structural rules that keep the later fix a data drop rather than a rewrite. **The data half is open and belongs to architecture** — where romanised JP set names come from. Two candidates: a hand-maintained table of ~20 current sets (rots ~6×/year), or a second reference source. Nothing in the IA depends on which. | Open — architecture, IA unblocked |
| 16 | **A delisted product has no state.** continente.pt removes a SKU by 302-redirecting its URL to the homepage; half the TCG URLs in its sitemap are already dead this way. The app has states for in stock, out of stock and gone-already, but nothing for *this product no longer exists*. | A watched SKU that is delisted is not coming back, and telling a user "we'll ping you when it returns" is then a lie. Given the measured churn, this is a common case rather than an edge one. | Open |
| 17 | ~~**The filter's level 1 is 75% longer than it was designed for.** Sized against 12 series; the real figure is **21**.~~ | 12 rows fit a phone screen and were the whole argument for the two-level filter over a flat list. 21 rows scroll. | **Closed 2026-10-06 from the other end.** Level 1 now lists only the series that hold product, so its length is set by the catalogue and not by the taxonomy — against the live data it is 3 rows, not 21. The operator's reason was not length but honesty: a filter row that leads to an empty screen is a dead end dressed as a choice. The length problem went away as a side effect, and it can return — if coverage ever grows to 21 stocked series, re-open this. |
| 18 | **"Recently out of stock" is 14 days, and nobody measured it.** The window a sold-out product stays visible before its card, and possibly its whole collection, leaves the feed. | Too short and the restock alert arrives for a product the user can no longer find in the app. Too long and the feed fills with grey cards that are never coming back — which is also Q16, since a *delisted* product looks identical to a sold-out one from here. | Open — `[ASSUMPTION]`, resolve against real restock intervals once enough have been observed |
| 19 | **Listings are merged into one product on title similarity, without confirmation.** Operator decision 2026-10-06: *merge aggressively, flag the guess*. | A wrong merge shows two different boxes as one product with two prices, and the cheaper row sends the user to something they did not want. Flagged on the detail page, which puts the check on the user — acceptable while continente is the only source and no merge can actually occur, and untested the moment a second retailer comes online. | Open — re-check when a second retailer is live |

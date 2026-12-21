---
title: "DESIGN: Pokemon TCG Watcher"
status: final
created: 2026-09-24
updated: 2026-10-06
sources:
  - ../../briefs/brief-pokemon-tcg-watcher-2026-09-24/brief.md
  - ../../briefs/brief-pokemon-tcg-watcher-2026-09-24/addendum.md
  - ./imports/ui-reference-001-notes.md
  - ./mockups/color-themes-1.html
  - ./mockups/key-feed.html
  - ./mockups/key-feed-collections.html
  - ./mockups/key-feed-dark.html
  - ./mockups/key-match-confirmation.html
  - ../../../../spike/REPORT.md
name: Poké Bright (Held)
description: Restock-alert surface for Pokémon TCG in Portugal. Calm base, loud exception — colour encodes stock state and nothing else.
colors:
  # --- surfaces ---
  page: '#F7F8FC'
  page-dark: '#0C0E14'
  card: '#FFFFFF'
  card-dark: '#151924'
  card-demoted: '#EDF0F7'
  card-demoted-dark: '#0C0E14'
  card-demoted-hairline-dark: '#1C2130'
  image-well: '#FFFFFF'
  image-well-dark: '#1C2130'
  image-well-on-alert-dark: '#171200'
  image-well-demoted: '#E4E8F0'
  image-well-demoted-dark: '#151924'
  price-container: '#EDF0F7'
  price-container-dark: '#1C2130'
  # --- ink ---
  text-heading: '#14161C'
  text-heading-dark: '#F4F6FB'
  text-body: '#3E4453'
  text-body-dark: '#B3BACB'
  text-muted: '#686E7D'
  text-muted-dark: '#7A8192'
  group-header: '#5B6274'
  group-header-dark: '#858DA0'
  # --- the one high-contrast accent ---
  accent-action: '#14161C'
  accent-action-dark: '#F2F4FA'
  accent-action-ink: '#FFFFFF'
  accent-action-ink-dark: '#0C0E14'
  # --- reserved alert colours (never used outside NEW / BACK IN STOCK) ---
  alert-loud-surface: '#FFCB05'
  alert-loud-surface-dark: '#FFCB05'
  alert-loud-ink: '#1A1400'
  alert-loud-ink-dark: '#171200'
  alert-badge: '#E91515'
  alert-badge-dark: '#DE332A'
  alert-badge-ink: '#FFFFFF'
  alert-badge-ink-dark: '#FFFFFF'
  # --- stock signalling ---
  stock-available: '#12A150'
  stock-available-dark: '#2FD46F'
  stock-gone: '#686C75'
  stock-gone-dark: '#757B8B'
  # --- borders and dividers ---
  border-chip: '#E2E6EF'
  border-tag: '#DBE0EA'
  border-control: '#D3D8E3'
  border-slot: '#C7CDDA'
  divider-row: '#F1F3F8'
  border-chip-dark: '#262C3B'
  border-tag-dark: '#2A3142'
  border-control-dark: '#323A4D'
  border-slot-dark: '#394154'
  divider-row-dark: '#1E2430'
  # --- non-product ---
  chrome-doc: '#DCDEE4'
typography:
  font-stack:
    note: 'Platform system sans — iOS SF Pro Display / Android Roboto. No custom typeface has been selected; the import-001 geometric character is approximated with weight 800 and negative tracking, not with a bespoke face. See Open Questions.'
  screen-title:
    fontSize: 26px
    fontWeight: '800'
    letterSpacing: '-0.035em'
    lineHeight: '1'
  screen-subtitle:
    fontSize: 11px
    fontWeight: '600'
  sheet-title:
    fontSize: 19px
    fontWeight: '800'
    letterSpacing: '-0.03em'
  sheet-subtitle:
    fontSize: 10px
    fontWeight: '600'
  collection-name:
    fontSize: 15.5px
    fontWeight: '800'
    letterSpacing: '-0.028em'
    lineHeight: '1.1'
  collection-meta:
    fontSize: 8.5px
    fontWeight: '700'
    letterSpacing: '0.075em'
    note: 'Uppercase. Series name + release date.'
  card-title:
    fontSize: 11.5px
    fontWeight: '700'
    lineHeight: '1.26'
    letterSpacing: '-0.008em'
    note: 'Clamped to 2 lines, fixed min-height so nothing reflows between card states.'
  price:
    fontSize: 11px
    fontWeight: '800'
    letterSpacing: '-0.01em'
  state-pill:
    fontSize: 8.5px
    fontWeight: '800'
    letterSpacing: '0.13em'
    note: 'Uppercase. NEW badge and OUT OF STOCK pill.'
  ribbon:
    fontSize: 9px
    fontWeight: '800'
    letterSpacing: '0.11em'
    note: 'Uppercase. BACK IN STOCK ribbon only.'
  status-note:
    fontSize: 9.5px
    fontWeight: '600'
  shop-tag:
    fontSize: 8.5px
    fontWeight: '700'
    letterSpacing: '0.02em'
  row-title:
    fontSize: 13px
    fontWeight: '700'
    letterSpacing: '-0.018em'
  row-meta:
    fontSize: 9px
    fontWeight: '700'
    letterSpacing: '0.06em'
    note: 'Uppercase. Series year range, set release date.'
  button-primary:
    fontSize: 14px
    fontWeight: '800'
    letterSpacing: '-0.01em'
rounded:
  sm: 8px
  md: 11px
  lg: 15px
  xl: 20px
  '2xl': 22px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 10px
  '4': 12px
  '5': 16px
  '6': 24px
  gutter: 10px
  margin-screen: 16px
  card-pad: 8px
  group-gap: 14px
  feed-bottom-inset: 28px
  image-fallback-inset: 12px
components:
  product-card:
    radius: '{rounded.2xl}'
    padding: '{spacing.card-pad}'
    surface: '{colors.card}'
    frame: '2px solid transparent'
    title: '{typography.card-title}'
    titleColor: '{colors.text-heading}'
  product-card-new:
    surface: '{colors.alert-loud-surface}'
    frame: '{colors.alert-loud-surface}'
    badge: '{colors.alert-badge}'
    badgeInk: '{colors.alert-badge-ink}'
    titleColor: '{colors.alert-loud-ink}'
    priceChip: '#FFFFFF'
    yellowArea: '100%'
  product-card-back-in-stock:
    surface: '{colors.card}'
    frame: '{colors.alert-loud-surface}'
    ribbonFill: '{colors.alert-loud-surface}'
    ribbonInk: '{colors.alert-loud-ink}'
    titleColor: '{colors.text-heading}'
    priceChip: '{colors.price-container}'
    yellowArea: '~17%'
  product-card-in-stock:
    surface: '{colors.card}'
    dot: '{colors.stock-available}'
    statusText: '{colors.text-body}'
    yellowArea: '0%'
  product-card-out-of-stock:
    surface: '{colors.card-demoted}'
    imageWell: '{colors.image-well-demoted}'
    imageFilter: 'grayscale(1) opacity(0.42)'
    ink: '{colors.stock-gone}'
    priceChip: 'transparent, 1px {colors.stock-gone} outline, strikethrough'
    chevron: '{colors.stock-gone}'
    yellowArea: '0%'
  image-well:
    height: '84px (single-column / anatomy) · 72px (two-up feed)'
    radius: '{rounded.lg}'
    fill: '{colors.image-well}'
    fit: 'contain, never crop'
  image-fallback:
    asset: './assets/image-fallback-card-back.png — Pokemon card back, 800x800, trimmed to the card edge on a transparent background'
    usage: 'shown in {components.image-well} whenever a retailer record has no usable image'
    fit: 'contain, never crop — identical geometry to a real product image'
    inset: '{spacing.image-fallback-inset}'
    opacity: '0.6 — the one image in the app never shown at full strength'
    tint: 'none — never recoloured to match card state'
    out-of-stock: 'inherits grayscale(1) opacity(0.42) like any other image'
  price-chip:
    radius: '{rounded.full}'
    fill: '{colors.price-container}'
    ink: '{colors.text-heading}'
    type: '{typography.price}'
  card-chevron:
    glyph: '›'
    fontSize: '20px'
    ink: '{colors.accent-action}'
    inkGone: '{colors.stock-gone}'
    note: 'affordance, not a control — the whole card is the control. Replaced the 30px CTA circle 2026-10-06.'
  shop-tag:
    radius: '{rounded.full}'
    border: '1px {colors.border-tag}'
    ink: '{colors.text-muted}'
    fill: 'transparent'
    type: '{typography.shop-tag}'
    label: 'a count, never a name — "In 3 shops" when buyable, "At 2 shops" when not. No status dot.'
    note: 'carried the retailer name until 2026-10-06; removed on operator decision'
  detail-bar:
    backButton: '36px circle, {colors.accent-action} fill, {colors.accent-action-ink} glyph, hit area 44px'
    label: '11px/700, 0.09em, uppercase, {colors.text-muted} — the collection, not the product'
    note: 'a pushed screen, never a sheet; no grabber, no scrim, no close cross'
  product-title:
    type: '{typography.sheet-title}'
    sub: '{typography.sheet-subtitle} at {colors.text-muted}'
    note: 'in the body above the offer list, not in the bar'
  product-hero:
    height: '148px'
    radius: '18px'
    fill: '{colors.image-well}'
    border: '1px {colors.border-tag}'
    fit: 'contain, never crop'
  offer-row:
    minHeight: '54px'
    divider: '1px {colors.divider-row}'
    shop: '14px/800, {colors.text-heading}'
    state: '9px/700, 0.07em, uppercase, {colors.stock-available}'
    retailerTitle: '10px/600, {colors.text-muted} — shown only when it differs from the canonical title'
    price: '{components.price-chip} at 13px'
    outboundGlyph: '↗ 13px {colors.accent-action}'
    gone: 'all ink {colors.stock-gone}, price struck outline, outbound glyph removed entirely'
    note: 'no row is styled as the recommended one'
  product-note-block:
    radius: '14px'
    fill: '{colors.price-container}'
    ink: '{colors.text-muted}'
    fontSize: '10.5px'
  product-gone-block:
    radius: '16px'
    fill: '{colors.price-container}'
    lead: '13px/800 {colors.text-heading}'
    body: '11px {colors.text-body}'
  detail-meta-row:
    divider: '1px {colors.divider-row}'
    label: '9.5px/800, 0.09em, uppercase, {colors.text-muted}'
    value: '12.5px/700, right-aligned, {colors.text-heading}'
  collection-header:
    symbolSlot: '36px, {rounded.md}, 1.5px dashed {colors.border-slot}'
    name: '{typography.collection-name}'
    meta: '{typography.collection-meta}'
    countChip: '{colors.price-container}'
    countChipUnmatched: 'transparent, 1px dashed {colors.stock-gone}'
    nativeScriptName: '10.5px/700, letterSpacing 0, {colors.text-muted}, inline after name — JA sets only'
    englishApprox: '10.5px/600, sentence case, {colors.text-muted}, own line, always prefixed ≈'
  filter-strip-chip:
    radius: '{rounded.full}'
    fill: '{colors.card}'
    border: '1px {colors.border-chip}'
    activeFill: '{colors.accent-action}'
    activeInk: '{colors.accent-action-ink}'
  series-row:
    codeChip: '40x26px, {rounded.sm}, {colors.price-container}, mono'
    title: '{typography.row-title}'
    meta: '{typography.row-meta}'
    divider: '1px {colors.divider-row}'
  set-row:
    symbolSlot: '34px, {rounded.md}, 1.5px dashed {colors.border-slot}'
    title: '{typography.row-title}'
    checkbox: '23px circle, 1.6px {colors.border-control}; selected fills {colors.accent-action}'
    selectedRowTint: '#FBFCFE'
  filter-action-bar:
    applyButton: '50px pill, {colors.accent-action}, {typography.button-primary}'
    clearButton: '50px pill, {colors.price-container}, {colors.text-body}'
  profile-button:
    size: '38px circle'
    fill: '{colors.accent-action}'
    glyph: '1.6px stroked head and shoulders in {colors.accent-action-ink}'
    hitArea: '44px, extended past the painted circle to meet the tap-target floor'
    note: 'Replaces the header filter button, 2026-09-30. Opens Preferences. Collection filtering moved to the chip below, which already reports the current filter state.'
  match-confirm-control:
    layout: 'Two equal-width tiles, side by side, below the proposal block'
    confirm: 'Solid {colors.accent-action} tile, white tick inside a white-stroked circle, label "Yes, correct"'
    reject: 'White tile, 2px {colors.accent-action} rule, near-black cross inside a rounded square, label "No, wrong set"'
    note: 'Differentiated on four non-colour channels — glyph, glyph container shape, tile fill inversion, text label. No hue carries meaning here.'
  confidence-line:
    segments: 3
    fill: '{colors.accent-action}'
    track: '{colors.price-container}'
    note: 'States why the app guessed what it guessed. Colourless.'
  queue-progress:
    bar: '{colors.accent-action} on {colors.price-container}'
    tickStrip: '20 segments, so the remainder is countable rather than inferred from a proportion'
---

# Pokémon TCG Watcher — Design Spine

> `DESIGN.md` and `EXPERIENCE.md` are peer contracts. Where either conflicts with a mock,
> a wireframe or the working files under `.working/`, **the spine wins**.

Product context is in the [brief](../../briefs/brief-pokemon-tcg-watcher-2026-09-24/brief.md);
collection / expansion dataset research is in its
[addendum](../../briefs/brief-pokemon-tcg-watcher-2026-09-24/addendum.md). Neither is restated here.

## Brand & Style

**Poké Bright (Held)** — toy-shop energy with the volume knob taped down. The brand's brights are
allowed into the system, but only the alert is permitted to use them at full strength. Everything
else is a calm, near-neutral browse surface.

The base visual language is inherited from [import 001](./imports/ui-reference-001-notes.md), a
three-screen mobile skincare/e-commerce concept supplied as a *visual language* reference only, not
an IA reference. What carries over:

- Light, airy, low density. Generous whitespace. Nothing shouts by default.
- Large, consistent corner radii; controls are full pills or perfect circles.
- A single near-black high-contrast accent — the profile button, primary buttons, the active filter
  chip, the card chevron, the outbound glyph on a retailer row. Black is the "do the thing" colour.
- Bold geometric / neo-grotesque sans headings, tight tracking, sentence case. Hierarchy is carried
  by **weight and size, not colour**.
- Price in a small rounded container. Understated.
- ~~A floating pill navigation bar of circular icons, detached from the screen edge.~~ Lifted from the
  reference and then **cut on 2026-09-30**: v1 has one root surface, and a four-item bar advertising
  destinations that do not exist is worse than no bar. See `EXPERIENCE.md` § Surfaces.

**One thing does not carry over — the system's defining departure.** Import 001 gave every
product its own decorative pastel tint — sage, peach, mint, powder blue, dusty rose — so tint carried
*product identity*. Those pastels are **retired**. In this system **tint encodes STATE, never identity
and never decoration**. The retired values are `#E3F0FF`, `#FFF1CC`, `#FFE4E4`; they are named here
only so nobody reintroduces them.

The governing posture is **calm base, loud exception**. Rarity is the mechanism that makes an alert
shout. If every card is decorated, nothing reads as an event — and the whole product is built around
one event being unmissable.

## Colors

Palette lifted verbatim from [`color-themes-1.html`](./mockups/color-themes-1.html),
variation 4, both light and dark. No new **hues** were invented — every colour below is a neutral, a
tint of one already in the palette, or the reserved yellow, red and green. Two near-white values
(`#FBFCFE` selected-row tint, and the image-well fills) originate in the mocks rather than the palette
file; they are flagged where they appear.

### Reserved colours

Three colours are reserved and appear nowhere outside their assigned job:

| Colour | Reserved for | Never used for |
|---|---|---|
| `{colors.alert-loud-surface}` `#FFCB05` | NEW and BACK IN STOCK only | Branding, decoration, ordinary cards, nav, buttons |
| `{colors.alert-badge}` `#EE1515` (light) / `#FF3B30` (dark) | The NEW badge. The app's only red. | Errors, destructive actions, validation, anything else |
| `{colors.accent-action}` `#14161C` (light) / `#F2F4FA` (dark) | Primary buttons, active nav, headings, the card chevron, the outbound glyph | Decorative fills |

Everything else is neutral: white or near-white cards, a blue-grey page, blue-grey price chips, and a
grey demotion ramp for out-of-stock.

### Card state palette — light

Locked from the mocks ([`key-feed.html`](./mockups/key-feed.html) card anatomy,
carried unchanged into [`key-feed-collections.html`](./mockups/key-feed-collections.html)).

| Slot | NEW | BACK IN STOCK | IN STOCK | OUT OF STOCK |
|---|---|---|---|---|
| Card surface | `#FFCB05` | `#FFFFFF` | `#FFFFFF` | `#EDF0F7` |
| Frame (2px) | `#FFCB05` | `#FFCB05` | none | none |
| Top ribbon | none | `#FFCB05` fill / `#1A1400` ink | none | none |
| Status mark | badge `#EE1515`, ink `#FFFFFF` | return glyph + elapsed, ink `#1A1400` | dot `#12A150`, text `#3E4453` | outline pill `#A8AEBD` |
| Title | `#1A1400` | `#14161C` | `#14161C` | `#A8AEBD` |
| Image well | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#E4E8F0`, image greyscale 42% |
| Price chip | `#FFFFFF` | `#EDF0F7` | `#EDF0F7` | transparent, `#A8AEBD` outline, struck through |
| Chevron | `#14161C` | `#14161C` | `#14161C` | `#A8AEBD` |
| Yellow area | 100% | ~17% | 0% | 0% |

The bottom-right slot held a 30px filled circular CTA in every mock up to 2026-10-06. It is now a bare
chevron glyph — see the **Chevron affordance** component row for why.

### Card state palette — dark

Dark mode is **committed**, not exploratory. It is derived from the Poké Bright dark palette and
reworked to exactly the same card logic: neutral by default, tint encodes state only, brand yellow
reserved, grey for gone.

Rendered as [`key-feed-dark.html`](./mockups/key-feed-dark.html).

| Slot | NEW | BACK IN STOCK | IN STOCK | OUT OF STOCK |
|---|---|---|---|---|
| Card surface | `#FFCB05` | `#151924` | `#151924` | `#0C0E14` (recessed to page) |
| Frame (2px) | `#FFCB05` | `#FFCB05` | none | hairline `#1C2130` |
| Top ribbon | none | `#FFCB05` fill / `#171200` ink | none | none |
| Status mark | badge `#FF3B30`, ink `#FFFFFF` | return glyph + elapsed, ink `#FFCB05` | dot `#2FD46F`, text `#B3BACB` | outline pill `#5E6678` |
| Title | `#171200` | `#F4F6FB` | `#F4F6FB` | `#5E6678` |
| Image well | `#171200` | `#1C2130` | `#1C2130` | `#151924`, image greyscale 42% |
| Price chip | `#F2F4FA` | `#1C2130` | `#1C2130` | transparent, `#5E6678` outline, struck through |
| Chevron | `#171200` | `#F2F4FA` | `#F2F4FA` | `#5E6678` |

The brand yellow does **not** darken in dark mode — `#FFCB05` is identical in both, which is precisely
what makes the alert detonate hardest against the `#0C0E14` night canvas. Its ink darkens very slightly
to `#171200`.

Three dark-mode rules are not simple palette swaps and are stated explicitly so they survive the build:

1. **Out of stock recesses; it does not grey.** A literal swap would land it on `#1C2130`, which sits
   *above* `{colors.card-dark}` and would promote the demoted state. In dark mode it drops to page
   colour with a hairline instead.
2. **The chevron inverts twice.** The rule is "furthest from its own surface", not "dark" or "light".
   Near-white on the neutral cards; near-black on the NEW flood, where near-white would be the weakest
   element present. Written for the filled CTA circle this slot used to hold, and it survived the CTA's
   removal unchanged — a bare glyph carries the rule just as literally as a filled circle did.
3. **Image wells go dark, not white.** Real retailer JPEGs carry baked-in white backgrounds and will read
   as a light block inside the well regardless; the well colour governs only the pillarbox bars. Six
   white rectangles would have competed with the alert cards. **Confirmed 2026-09-29, and stronger than
   assumed** — see Open Question 7: continente.pt's assets are *square* with the white baked in, so at a
   square-ish well there are no pillarbox bars and the well fill is never seen at all behind a real
   product image. The fill governs the fallback and the pillarbox case only.

`[ASSUMPTION]` **The dark badge is `#FF3B30`, not `#EE1515`.** The palette file defines a separate dark
alert-badge token. Brand yellow is deliberately mode-invariant, and the badge sits on that same invariant
yellow surface in both modes — so there is a real argument that the badge should be invariant too. Not
resolved; the palette file's value is carried for now.

`[ASSUMPTION]` **Image well fills are derived, not sourced.** The palette file defines no image-well token
in either mode; `#FFFFFF` / `#E4E8F0` light and `#1C2130` / `#151924` / `#171200` dark are all mock values.
Real retailer assets have now been looked at — see Open Question 7 — which resolves *what the images are*
but not *what the fills should be*, because the fills turn out to be almost never visible. The values
stand until a dark-mode build shows a case where they are.

`[ASSUMPTION]` **Dark border and divider values.** `border-chip`, `border-tag`, `border-control`,
`border-slot` and `divider-row` exist only as light mock values. The `-dark` variants are derived to
preserve the same separation weight against `{colors.card-dark}` and are unvalidated.

### `{colors.chrome-doc}` is not an app colour

`#DCDEE4` is the neutral grey document chrome the static mocks paint *behind the device frame*, and the
mock files annotate it "not a product token". The in-app canvas is `{colors.page}` `#F7F8FC`. It is
carried in the token set only so nobody mistakes it for the page surface when lifting hexes from the mocks.

### Contrast — load-bearing combinations

Measured against WCAG 2.2. **All five text failures were resolved on 2026-10-01** — see the note
below the table for what was traded to get there.

| Combination | Ratio | Target | Verdict |
|---|---|---|---|
| `{colors.alert-loud-ink}` on `{colors.alert-loud-surface}` — NEW card title | 12.1:1 | 4.5:1 | Pass |
| `{colors.text-heading}` on `{colors.card}` — card title | 18.1:1 | 4.5:1 | Pass |
| `{colors.text-body}` on `{colors.card}` — "In stock" status | 9.7:1 | 4.5:1 | Pass |
| `{colors.stock-available}` on `{colors.card}` — stock dot (non-text) | 3.4:1 | 3:1 | Pass |
| `{colors.alert-badge-ink}` on `{colors.alert-badge}` — NEW badge text | 4.6:1 | 4.5:1 | Pass |
| `{colors.alert-badge-ink}` on `{colors.alert-badge-dark}` — NEW badge, dark | 4.6:1 | 4.5:1 | Pass |
| `{colors.text-muted}` on `{colors.page}` — shop tag, subtitles | 4.8:1 | 4.5:1 | Pass |
| `{colors.stock-gone}` on `{colors.card-demoted}` — out-of-stock text | 4.6:1 | 4.5:1 | Pass |

**How they were resolved, 2026-10-01.** Each failing ink was darkened along its own hue until it
reached exactly AA against the *darkest* surface it can appear on — `{colors.card-demoted}` for
`stock-gone`, `{colors.page}` for the other two — and no further. Hue was preserved; nothing was
re-picked by eye. The two reds moved imperceptibly (`#EE1515` → `#E91515`, `#FF3B30` → `#DE332A`),
which keeps the badge recognisably the same red.

**What this costs, stated plainly.** The greys began as a graded hierarchy — `stock-gone` lighter
than `text-muted` — and they now sit within a few points of each other, because AA at these sizes is
a floor that both hit. **The hierarchy those greys used to carry has to come from somewhere else**:
weight, size, and position already do that work everywhere it mattered, which is why the loss is
acceptable rather than merely tolerated.

Demotion is likewise no longer carried by pale text. An out-of-stock card is still unmistakably
demoted by its surface, its grayscaled image at 0.42, its struck-through price and its drained chevron
— four channels, none of which require the words to be hard to read.

## Typography

No custom typeface has been selected. The mocks render on the platform system stack (SF Pro Display on
iOS, Roboto on Android), and the import-001 "bold geometric / neo-grotesque" character is approximated
with weight 800 and negative tracking rather than with a bespoke face. Choosing a real display face is an
open decision, not a captured one.

**The ramp is steep and hierarchy is by weight.** Screen titles sit at `{typography.screen-title}` —
26px / 800 / −0.035em — and everything below drops sharply. Collection names are the only other 800-weight
heading in the feed. Card titles are `{typography.card-title}`, clamped to exactly two lines with a fixed
minimum height so the card never reflows between states.

Uppercase with wide tracking is reserved for three roles only: `{typography.state-pill}`,
`{typography.ribbon}` and metadata labels (`{typography.collection-meta}`, `{typography.row-meta}`).
It signals "this is a label, not content".

`[ASSUMPTION]` **The ramp has not been tested against Dynamic Type.** The mocks were drawn at a fixed
390pt frame. The smallest steps — `{typography.state-pill}` and `{typography.shop-tag}` at 8.5px,
`{typography.row-meta}` at 9px — are below any sensible minimum and will break under accessibility text
sizes — which this product needs, because it alerts people who are not looking closely.
The ramp needs re-deriving against platform Dynamic Type scales.

## Layout & Spacing

Scale: 4 / 8 / 10 / 12 / 16 / 24. Screen margin is `{spacing.margin-screen}` 16px on both platforms.

**Grid: two product cards per row.** Smaller cards side by side, `{spacing.gutter}` 10px between them,
`{spacing.group-gap}` 14px between a grid and the next collection header. This corrects the earlier
single-large-card-per-row reading of import 001: two-up is what import 001 actually does, and it lets a
loud card sit visibly next to a calm one.

**The feed is one infinite stream.** No pagination control, ever. The bottom row is genuinely clipped by
the device edge, under a scrim that fades `{colors.page}` from transparent to opaque over the last 104–120px.

Collection headers section the stream without breaking it: symbol slot, name block, count chip, on a single
row above each grid. See [`key-feed-collections.html`](./mockups/key-feed-collections.html) for the
composition.

The feed ends `{spacing.feed-bottom-inset}` 28px above the safe-area inset. This replaced the 26px
nav clearance when the pill nav was cut on 2026-09-30; the value is now breathing room rather than
clearance for something.

## Elevation & Depth

Depth appears only where something genuinely floats.

- **Cards do not have shadows.** Card separation comes from surface tone against `{colors.page}` and from
  the 2px frame slot, not from elevation. A shadow on every card would flatten the difference between the
  calm cards and the loud one.
- **The filter apply button floats**: `0 12px 26px rgba(20,22,28,0.22)`.
- **Scrims, not shadows, signal continuation.** The filter sheet's action-bar gradient is a vertical fade
  to the underlying surface. The feed's bottom scrim went with the pill nav it was fading under; the feed
  now ends at a clipped row, which reads as continuation on its own.
- **Nothing else floats.** With the pill nav cut, the apply button is the only elevated surface in the
  system. Its shadow is load-bearing precisely because it is the only one.

`[ASSUMPTION]` Dark-mode shadow values are undefined. The light shadows are tinted with the near-black
accent; against `{colors.page-dark}` a black shadow is invisible and some other device (a hairline, a
lighter surface step) will be needed for the floating nav. Not decided.

## Shapes

Large, consistent radii; controls are pills or perfect circles. Nothing is square.

| Token | Value | Applied to |
|---|---|---|
| `{rounded.sm}` | 8px | Series code chip |
| `{rounded.md}` | 11px | Set symbol slot (10px in the denser set row) |
| `{rounded.lg}` | 15px | Image well (14px in the two-up feed card) |
| `{rounded.xl}` | 20px | "All collections" row |
| `{rounded.2xl}` | 22px | Product card |
| `{rounded.full}` | 9999px | Price chip, state pills, shop tag, filter chips, profile button, buttons, search field |

**Geometry is constant across all four card states.** Same radius, same fixed image well, same two-line
clamped title, same pill price chip, same price-row height. Nothing reflows when a card changes state, so
a scanning eye only has to notice colour and frame — which is exactly what makes the loud states readable
at arm's length. The price row holds a `min-height` floor at the height the 30px CTA circle used to give
it, so retiring the CTA did not quietly shorten every card.

Product imagery is **contained** in the well, never cropped to fill. That fixed well with a neutral fill is
the single mechanism that lets an inconsistent retailer image feed survive: pillarboxed portraits, upscaled
200px files, marooned 90px thumbnails, letterboxed banners and compression mush all read identically because
state, title, tag and price all sit *outside* the image on a fixed grid.

### The no-image fallback

A record with no usable image gets `{components.image-fallback}` in the same well, at the same geometry.
The product is never hidden and the card never reflows.

The asset is [`assets/image-fallback-card-back.png`](./assets/image-fallback-card-back.png) — the Pokémon
card back, 800×800, trimmed to the card edge on a transparent background. **Operator decision, 2026-09-29**,
overriding an earlier neutral mark. See Open Question 11 for what was traded away.

Four rules make it honest rather than decorative:

1. **It is always the same image.** Sameness is the point. A user who sees two fallbacks side by side
   reads "we have no picture of these", not "these are two similar products". The moment it varies it
   starts pretending to be a product photo.
2. **It is presented at 0.6 opacity** — the only image in the app deliberately not shown at full strength.
   This is the load-bearing rule, and it is doing two jobs. The card back is a saturated, high-contrast
   navy image; at full strength a row of them competes with the yellow alert cards for exactly the
   attention the colour system spends everything to reserve, and **a missing image must never be able to
   out-shout a restock.** It also stops the card back reading as an actual product — a sealed deck or a
   card lot is a plausible Pokémon TCG SKU, and a fallback that could be mistaken for stock is worse than
   no image at all. Held back, it reads as a watermark. One number; raise it and both problems return.
3. **It has no background plate.** The supplied asset is correctly trimmed, so nothing punches a light
   rectangle into `{colors.image-well-dark}` or `{colors.image-well-on-alert-dark}`.
   `{spacing.image-fallback-inset}` keeps it off the well edge so it reads as placed, not cropped.
4. **It never carries state.** No tint, no recolour, no yellow variant on a NEW card. State lives on the
   frame, ribbon, badge and status line — the fallback is inert. It does inherit the OUT OF STOCK
   greyscale, because that treatment applies to the well's contents as a whole.

This narrows the operator's standing "no random defaults" rule rather than reversing it. That rule was
aimed at generated or stock imagery standing in for a product the app cannot show. A single fixed mark
that reads as *absence* is a different object: it does not claim to be the product, it reports that there
is no picture of it.

## Components

Visual specs. Behavioural rules live in `EXPERIENCE.md` § Component Patterns.

| Component | Anatomy and visual rules |
|---|---|
| **Product card** | `{rounded.2xl}` radius, `{spacing.card-pad}` padding, 2px transparent frame slot. Vertical order: [ribbon] → image well → status line → title → shop tag → price row. Four state variants below; geometry identical across all four. **A card is a product, not a listing** (2026-10-06): one physical box, with every shop that stocks it folded behind it. |
| **— NEW** | Yellow **floods** the whole card: surface and frame both `{colors.alert-loud-surface}`. Badge `{colors.alert-badge}` with `{colors.alert-badge-ink}` text reading "New". Title drops to `{colors.alert-loud-ink}`. Price chip goes pure white so it still separates from the flood. Shop tag border darkens to `rgba(26,20,0,0.22)` — no new hue introduced. |
| **— BACK IN STOCK** | Yellow **frames** a white card: 2px `{colors.alert-loud-surface}` border plus a full-bleed top ribbon in the same yellow carrying an elapsed-time stamp ("Back 14 min ago"). Card body stays `{colors.card}`. Roughly 17% yellow area against NEW's 100%. |
| **— IN STOCK** | Deliberately unremarkable. `{colors.card}`, no frame, no ribbon, no tint. A 6px `{colors.stock-available}` dot and the words "In stock" in `{colors.text-body}`. |
| **— OUT OF STOCK** | `{colors.card-demoted}` surface, image well `{colors.image-well-demoted}` with the image at `grayscale(1) opacity(0.42)`, all text `{colors.stock-gone}`, price struck through in an outline chip, chevron drained to `{colors.stock-gone}`. Demoted, not deleted — the card still opens, because its detail page is where the "tell me when it's back" story is told. |
| **Image well** | Fixed height (84px in the single-column anatomy view, 72px in the two-up feed), `{rounded.lg}`, `{colors.image-well}` fill, image contained. Never cropped, never letterbox-hidden. |
| **Price chip** | `{rounded.full}`, `{colors.price-container}` fill, `{typography.price}`. Bottom-left of the card. Inverts to pure white on NEW, to a struck outline on OUT OF STOCK. |
| **Chevron affordance** | A bare `›` glyph, 20px, `{colors.accent-action}`, bottom-right of the card, draining to `{colors.stock-gone}` when the product is not purchasable. **Replaced the 30px filled CTA circle, 2026-10-06.** The circle was a second tap target promising a jump to a shop; once a card became a product that may span several shops, there was no single URL behind it and no neutral way to pick one. The whole card is now the one control, and this glyph is the affordance saying so — not a button, which is why it is a glyph and not a circle. |
| **Shop tag** | Outline pill, `{colors.border-tag}` border, `{colors.text-muted}` ink, fixed slot beneath the title. **A count, never a name** (operator decision 2026-10-06): "In 3 shops" when buyable, "At 2 shops" when not. It carried the shop's name when exactly one stocked the product; that is gone, and the small square leading dot went with it — a status dot beside a bare count encodes nothing. The slot's geometry is unchanged, so no card got shorter. **Deliberately colourless** — colour in this system means state, and a shop is not a state. Never overlaid on the product image. |
| **Detail bar** | Product detail only. A 36px `{colors.accent-action}` circular back control — hit area extended to 44px, same trick as the profile button — beside an 11px uppercase tracked `{colors.text-muted}` label naming **the collection, not the product**. Top padding matches the feed app bar's, so the two destinations start at the same y and the swap between them does not jump. **No grabber, no scrim, no close cross**: this is a screen you came to, not a panel over the one you were on. |
| **Product title** | Product detail only. `{typography.sheet-title}` over a `{typography.sheet-subtitle}` line in `{colors.text-muted}` carrying set and shop count. Lives **in the body, above the offer list** rather than in the bar — a two-line product name truncated into a 56px bar is the identification question going unanswered on the one screen that exists to answer it. |
| **Product hero** | Product detail only. 148px-tall well, 18px radius, `{colors.image-well}` fill, 1px `{colors.border-tag}` hairline, image contained. The card's well at three times the size, with the same contain-never-crop rule and the same `{components.image-fallback}` when there is no image. |
| **Retailer offer row** | Product detail, and **the screen's whole point**. Full-width row, 54px minimum height, `{colors.divider-row}` hairline between rows, none after the last. Left column: shop name at 14px/800, a 9px uppercase tracked state label in `{colors.stock-available}`, and — only when it differs from the canonical title — the shop's own wording at 10px in `{colors.text-muted}`. Right column: the price in a `{colors.price-container}` chip and a `↗` outbound glyph in `{colors.accent-action}`. **No row is styled as the recommended one**: same weight, same chip, same glyph, every price on screen at once. The app shows where, the human picks. |
| **— offer row, out of stock** | Shop name and state label drop to `{colors.stock-gone}`, price becomes a struck-through `{colors.stock-gone}` outline chip, outbound glyph is **removed entirely** rather than drained. A shop that does not have it is still worth showing — it is where the product was, and where it may come back — but it is not somewhere to go. Drained, never hidden. |
| **Product note block** | `{colors.price-container}` fill, 14px radius, `{colors.text-muted}` ink at 10.5px. Carries the low-confidence merge caveat ("these listings were matched by name"). Colourless by the same rule as the **Confidence line**: an uncertain merge is not an error and must not be styled as one. |
| **Product gone block** | `{colors.price-container}` fill, 16px radius, a 13px `{colors.text-heading}` lead line over 11px `{colors.text-body}`. Sits below the offer list on a product nobody currently stocks. **It no longer offers patience, it hands over to a control** (2026-10-06): it used to promise an alert outright ("you get an alert the moment any shop lists it again"), which watch-filtering made false. It now ends on *"Ask to be told and we'll ping you the moment any shop lists it again"* and the watch pills follow immediately — the promise became conditional, so the sentence had to become an offer and sit next to the thing that accepts it. |
| **Watch pill** | Product detail, **above** the offer list — the one control on that screen that does not send the reader out to a shop, and under a list of outbound links it would never be found. On an out-of-stock product the **Product gone block** comes first, so that its closing sentence ("Ask to be told and we'll ping you…") runs straight into the control that makes it true; in stock, the pill sits directly under the title. A muted 9.5px `{colors.text-muted}` line beneath states the silence-by-default rule once. `{rounded.full}`, 36px painted against a 44pt floor, 11.5px/700. Off: `{colors.card}` fill, `{colors.border-tag}` border, `{colors.text-body}` ink. On: fills `{colors.accent-action}` with `{colors.accent-action-ink}` ink — **filled, not ticked**, because at this size a tick is a detail and the state has to survive a glance. Deliberately lighter than a retailer offer row: watching is a side bet, buying is the act. |
| **— the second pill** | **Only drawn when the product is out of stock**, and at most one of the two is ever lit. The pair is a *containment*, not a choice between equals — "Watch" already includes the restock, so the second pill is the smaller question, *only* tell me when it exists. Two targets rather than two checkboxes for exactly that reason; a checkbox pair would read as additive. Labels change to state rather than carrying a separate indicator: `Watch → Watching`, `Notify when available → Will tell you`. |
| **Match module** | Product detail, unmatched products only. **Below the offer list, above the meta rows** — stated precisely because "below the gone block" was not enough and the two surfaces drifted apart on it (2026-10-08). The meta rows are provenance and the **Detail meta row** puts provenance last on purpose; this module is the one thing on an unmatched page meant to be *acted on*, and placing it under four rows of reference data demotes it to a footnote. The one block on the page that is a **question** rather than a fact, and drawn as one: `{rounded.xl}` radius, `{colors.card}` fill, **1px dashed `{colors.border-slot}`** — literally the same border the Unmatched bucket header draws, which uses it to mean *this should not stay like this*. Vertical order: 14px/800 `{colors.text-heading}` question → 10.5px `{colors.text-muted}` body → selected-chip tray → search field → option list → error line → save button. |
| **— match option row** | 46px minimum, `{colors.divider-row}` hairline, none after the last. Latin set name at 12.5px/700 `{colors.text-heading}` leading, **the set's own script inline after it** at 10.5px/600 `{colors.text-muted}` — same rule and same reasoning as the Japanese collection header. Series and year right-aligned at 9px uppercase tracked `{colors.text-muted}`. A `+` / `✓` tick glyph at the tail, 22px slot, going `{colors.text-muted}` → `{colors.stock-available}` when picked. **The list is capped at 12 and never scrolls**: it sits inside the page's own scroll, and a nested scrolling region is a trap on a touch screen. Search is how the rest is reached. |
| **— match save button** | Full width, 44px, 14px radius, `{colors.accent-action}` fill. Label counts rather than generalises: `File this product` / `File under N sets`. **Disabled rather than hidden** when nothing is picked — the button is what tells you an answer is wanted at all. Disabled state drops to `{colors.price-container}` with `{colors.text-muted}` ink. |
| **Watched-product row** | Preferences, inside **Your watched products**. Title, then a meta line carrying stock state, shop count and price, then **the watch kind spelled out in words** ("New shops and price changes" / "Telling you when it's back") rather than as an icon — this list exists to answer *what did I sign up for*, and an icon makes that a second question. A separate outlined **Stop** target, never a swipe: the gesture is undiscoverable and this is the only place the watch can be undone. A product that has since been delisted keeps its row and reads "No longer listed" — see Open Question 16. |
| **Detail meta row** | Label / value pair, `{colors.divider-row}` hairline, none after the last. Label 9.5px uppercase tracked in `{colors.text-muted}`, value 12.5px/700 right-aligned in `{colors.text-heading}`. Provenance, deliberately at the bottom: set, series, print run, format. |
| **Collection header** | Left: 36px dashed `{colors.border-slot}` symbol slot for the TCGdex set symbol. Centre: set name at `{typography.collection-name}`, series + release date at `{typography.collection-meta}`. Right: count chip in `{colors.price-container}`. |
| **Collection header — Japanese set** | Same geometry, three names stacked by how strong the claim is. Latin name at `{typography.collection-name}` leading, **the set's own script inline after it** at 10.5px/700 `{colors.text-muted}` with letter-spacing reset to 0 — `collection-name`'s −0.028em is tuned for Latin and crowds CJK glyphs. Series and date on the meta line as usual. Then, when a counterpart is known, a third line: **`≈ English release`** at 10.5px/600 `{colors.text-muted}`, sentence case. Deliberately *not* the tracked uppercase of the meta line — that line is a hedge, and shouting a hedge reads as a claim. The `≈` is never dropped and the English name never becomes the header's name. |
| **Unmatched bucket header** | A collection-header variant, same geometry. Dotted empty symbol slot on `{colors.card-demoted}`, name "Unmatched", secondary line "Retailer title does not name a set", and a **dashed `{colors.stock-gone}` count chip** instead of the solid one. The dashed treatment is load-bearing: it must read as a queue that should be shrinking, not as a category that belongs there. |
| **Filter state strip** | A row of `{rounded.full}` chips under the header showing what is currently applied. Active chip fills `{colors.accent-action}`. A dashed ghost chip marks an available-but-unapplied filter. This is the tap target into the filter sheet. |
| **Filter sheet** | White sheet with a grabber, `{typography.sheet-title}` title with a count subtitle, a `{colors.price-container}` circular close button, and a floating action bar. Level 2 adds a `{colors.accent-action}` circular back button. |
| **Series row** (filter level 1) | Mono code chip (`me`, `sv`, `swsh`) in `{colors.price-container}`, series name at `{typography.row-title}`, year range at `{typography.row-meta}`, set count, chevron. `{colors.divider-row}` hairline between rows. Current series carries a filled `{colors.accent-action}` "Current" tag; concluded series carry an outline tag. |
| **Set row** (filter level 2) | 34px dashed symbol slot, English set name, release date, 23px circular multi-select checkbox that fills `{colors.accent-action}` when on. Selected rows get a `#FBFCFE` tint. Upcoming sets grey their name to `{colors.stock-gone}` and carry a dashed "Upcoming" pill. |
| **Set search field** | Filter level 2 only. 42px `{rounded.full}` field, `{colors.price-container}` fill, magnifier glyph and placeholder in `{colors.text-muted}`, caret in `{colors.accent-action}`. Sits above the selected-chip tray. |
| **Selected-chip tray** | Filter level 2. `{rounded.full}` chips in `{colors.price-container}` with `{colors.text-body}` ink and a `{colors.text-muted}` dismiss glyph. Wraps; sits between the search field and the set list so the current selection is visible without scrolling. |
| **Filter action bar** | Bottom-anchored over a gradient-to-white. `Clear` in `{colors.price-container}`; `Apply` as a 50px `{colors.accent-action}` pill with a translucent count badge. |
| **Profile button** | 38px `{colors.accent-action}` circle in the feed header, head-and-shoulders glyph stroked 1.6px in `{colors.accent-action-ink}`. Hit area extended to 44px past the painted edge. Opens Preferences. Replaced the filter button and the cut pill nav, 2026-09-30. |
| **Set assignment picker** | No separate visual spec: it is the **Filter sheet** with **Series row** and **Set row**, rendered in single-select assignment mode. The checkbox reads as a radio selection rather than a multi-select tick; everything else — geometry, symbol slots, search field, action bar — is identical. The operator must not have to learn a second taxonomy UI. |
| **Match confirm control** | Two equal-width tiles below the proposal block, per [`key-match-confirmation.html`](./mockups/key-match-confirmation.html). **Confirm**: solid `{colors.accent-action}` tile, white tick in a white-stroked circle, label "Yes, correct". **Reject**: `{colors.card}` tile with a 2px `{colors.accent-action}` rule, near-black cross in a rounded square, label "No, wrong set". Differentiated on four non-colour channels — glyph, glyph container shape, fill inversion, text label. No hue carries meaning; a green tick and a red cross would also break the reserved-colour rule. |
| **Confidence line** | Three segments, `{colors.accent-action}` fill on a `{colors.price-container}` track, beside the proposed set, with a plain-language reason beneath. Colourless: a low-confidence match is not an error and must not be styled as one. |
| **Queue progress** | Bar plus a 20-segment tick strip, so the remainder reads as a countable number of items rather than a percentage. The queue must look finite and shrinking. |
| **Resolution confirmation** | Outline tick, not a filled one — acknowledgement, not celebration. The written alias shown literally in mono (`…tin colecionavel mega evolution → set: me01`), the count struck through and decremented (`6 → 5`), and an `Undo` in `{colors.text-body}`. No colour, no animation. |

## Do's and Don'ts

| Do | Don't |
|---|---|
| Let colour mean **state** and only state | Tint a card by product, retailer, category, or for decoration |
| Distinguish NEW from BACK IN STOCK by **geometry and yellow area** — flood vs frame, roughly 6× | Introduce a second loud hue to separate the two alert states. That reintroduces exactly the clutter the tint-encodes-state decision removed |
| Keep `#FFCB05` for NEW and BACK IN STOCK only | Use brand yellow as a brand colour — in headers, logos, nav, empty states, buttons |
| Keep `#EE1515` / `#FF3B30` for the NEW badge only | Use that red for errors, destructive actions or validation. It is not an error colour here |
| Keep `{colors.accent-action}` as the one high-contrast accent | Add a second accent for emphasis |
| Use the **retailer-supplied** product image, however bad | Substitute generated, stock or illustrated imagery for a product the retailer *did* picture |
| Use `{components.image-fallback}`, unchanged, when there is no retailer image at all | Vary it, tint it, or produce a second fallback. Its whole job is to be recognisably the same absence every time |
| Hold the fallback at 0.6 opacity | Render it at full strength. It then reads as a product the app is claiming to have, and competes with the alert cards |
| Contain the image in a fixed neutral well | Crop to fill, or let image aspect ratio change card height |
| Keep geometry identical across all four card states | Make the loud card bigger, taller, or reflow the grid around it |
| Two cards per row | One large card per row; three-up; masonry |
| Infinite scroll | Pagination controls, "load more" buttons, page numbers |
| Show out-of-stock products as grey cards in the browse feed | Alert on them. Alerts are purchasable-only |
| Keep the shop tag colourless | Give Toys R Us and Continente their own brand colours |
| Style every retailer offer row identically | Highlight the cheapest row, badge one "best price", or sort-and-crown. Showing all the prices is the help; choosing is not ours to do |
| Keep ordinary in-stock cards boring | Decorate the calm base. If everything shouts, nothing does |
| Leave the retired pastels retired | Reuse `#E3F0FF`, `#FFF1CC`, `#FFE4E4` anywhere |
| Keep the match confirmation queue fully colourless — yellow, red **and** the stock green are all excluded | Use a green tick and a red cross. It breaks the reserved-colour rule and fails colour-blind users in the same stroke |
| In dark mode, recess out-of-stock to page colour | Swap it to `#1C2130`, which sits *above* the card surface and would promote the demoted state |

## Open Questions

| # | Question | Why it matters | Status |
|---|---|---|---|
| 1 | ~~**The affiliate disclosure is not actually visible** — 2.5:1.~~ | The hard constraint was that the affiliate relationship be *visibly* disclosed. | **Moot 2026-10-02.** Affiliate was dropped from the product; there is no commission and so nothing to disclose. The component, its `disclosure-text` colour and its typography token are all removed. (It had been closed 2026-10-01 by darkening `#99A0B0` → `#6A6F7A`.) |
| 2 | ~~**Out-of-stock text measures 1.9:1.**~~ | Demotion is intentional; illegibility is not. | **Closed 2026-10-01.** `{colors.stock-gone}` darkened `#A8AEBD` → `#686C75`, now 4.6:1 on `{colors.card-demoted}`. Demotion still reads — see the note under the contrast table for the four channels that carry it. |
| 3 | ~~**NEW badge text fails AA** — 4.4:1 light, 3.6:1 dark.~~ | The badge is one of the three carriers of the NEW state for colour-blind users. | **Closed 2026-10-01.** `#EE1515` → `#E91515` and `#FF3B30` → `#DE332A`, both 4.6:1 against white ink. Question 9 is unaffected: the two reds still differ by mode. |
| 4 | ~~**Muted text fails AA** — 3.2:1.~~ | At the time, the retailer tag was the only thing telling a user where to buy. | **Closed 2026-10-01.** `{colors.text-muted}` darkened `#8A90A0` → `#686E7D`, now 4.8:1 on `{colors.page}` and 5.1:1 on `{colors.card}`. |
| 5 | **Type ramp is untested against Dynamic Type.** Smallest steps are 8.5–9px at a fixed 390pt frame. | The product alerts people who are not looking closely — glanceability is the point. | Open |
| 6 | **No typeface has been selected.** Import 001's geometric character is currently approximated with system-sans weight and tracking. | Affects the entire heading treatment. Cheap to defer, expensive to retrofit. | Open |
| 7 | **Image well fills are derived, not sourced, in both modes.** | **Real assets sampled 2026-09-29** (`../../../../spike/REPORT.md`). continente.pt serves one canonical `…-frente.jpg` per SKU from a Demandware CDN, **square, with a white background baked in** — so at a square-ish well the fill is invisible behind any real product image, and the derived values govern only the fallback and the pillarbox case. Two things the sample *did* surface, both new: the packshots are **highly saturated** and will compete with `{colors.alert-loud-surface}` in a two-up grid, and the CDN honours an arbitrary `?sw=`/`?sh=` — the URL in the product JSON-LD defaults to **280px**, which is under-resolution for a retina card and must be rewritten for the display density rather than used verbatim. | Partly resolved |
| 8 | **Dark-mode borders, dividers and elevation are derived, not sourced.** Black shadows are invisible on `{colors.page-dark}`, so the floating nav needs another device. | Dark mode is committed, so these must be resolved. | `[ASSUMPTION]` |
| 9 | **Should the NEW badge red be mode-invariant?** `#EE1515` light / `#FF3B30` dark comes from the palette file, but the badge sits on brand yellow, which *is* invariant. | A badge that shifts hue on a surface that does not is arbitrary. Cheap to settle. | `[ASSUMPTION]` |
| 10 | ~~No fallback rule for retailer records with no image.~~ | **Resolved 2026-09-29.** [`assets/image-fallback-card-back.png`](./assets/image-fallback-card-back.png), specified as `{components.image-fallback}`. | Closed |
| 11 | **The fallback is TPCi's card-back artwork, bundled as the app's own asset.** The decision was delegated, answered *no* on rights and design grounds, then **overridden by the operator**, who supplied a trimmed card back and instructed it be kept. | The **design** half of the objection is mitigated in the spec: rule 2 holds the image at 0.6 opacity, so it neither competes with the alert cards nor passes for a real product. The **rights** half stands and is accepted, not solved — bundling TPCi artwork in the binary, the store listing and the screenshots is a different act from displaying a retailer's product photo. **Restated 2026-10-02:** affiliate was dropped, so the commission half of the commercial argument is gone, but a paid tier is still in the product's vision and that is enough — fan-content tolerance ends at the point money is charged, not at the point a commission is earned. Failure mode is removal from the store. Cheap to reverse: swap one asset. [`assets/image-fallback-card-stack.svg`](./assets/image-fallback-card-stack.svg) is retained, unreferenced, as the drop-in replacement. | Accepted risk |
| 12 | **The original import-001 reference image is still not on disk.** `imports/` holds extracted notes only. | The notes are a reading, not the asset. Anything ambiguous in them cannot be checked. | Open |

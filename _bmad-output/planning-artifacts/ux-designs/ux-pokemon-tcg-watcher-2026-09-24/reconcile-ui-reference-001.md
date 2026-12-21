---
title: "Reconciliation: import 001 — UI base reference"
status: final
created: 2026-09-28
updated: 2026-09-28
input: ./imports/ui-reference-001-notes.md
---

# Reconciliation — import 001 (UI base reference)

The operator supplied a three-screen mobile skincare / e-commerce concept as a **visual language**
reference, with the instruction *"needs to be neat. use this design as base reference for the UI."*
This file accounts for every observation extracted from it: carried, transformed, or dropped.

`DESIGN.md` and `EXPERIENCE.md` win over this file and over the reference itself.

## Carried unchanged

| Observation from import 001 | Where it landed |
|---|---|
| Light, airy, calm, low density; generous whitespace; nothing shouts | `DESIGN.md` § Brand & Style — the "calm base" half of the governing posture |
| Near-white page background, content on cards | `{colors.page}` `#F7F8FC` on `{colors.card}` `#FFFFFF` |
| Large, consistent corner radius; controls are full pills or perfect circles | `DESIGN.md` § Shapes — "Nothing is square" |
| Solid near-black accent used sparingly, high contrast, "do the thing" colour | `{colors.accent-action}` `#14161C`, declared the app's **one** high-contrast accent |
| Large bold near-black headings, geometric/neo-grotesque sans, tight tracking; hierarchy by weight and size rather than colour | `DESIGN.md` § Typography — 800 weight, negative tracking, steep ramp |
| Price small, in a rounded container, bottom-left of card | `{components.price-chip}`, bottom-left, `{rounded.full}` |
| Primary CTA a filled circle with a single glyph, bottom-right, repeated at card and detail level | `{components.cta-circle}`, 30px, bottom-right, same at card and detail |
| Floating pill nav bar of circular icons, detached from the screen edge; active item a filled circle | `{components.pill-nav}`, `{spacing.nav-bottom-inset}` 26px off the edge |
| Two columns, comfortable gutters | Two-up grid, `{spacing.gutter}` 10px |

## Transformed

| Observation | What it became | Why |
|---|---|---|
| **Card tints: desaturated pastels, one per product. "The tint carries the product identity; the card is not neutral."** | **Retired.** Tint now encodes **state** only — `#FFCB05` for NEW and BACK IN STOCK, grey for gone, neutral otherwise. Retired values `#E3F0FF`, `#FFF1CC`, `#FFE4E4` are named in `DESIGN.md` so nobody reintroduces them. | Operator, on seeing the first theme render: *"theres too many colours on the card. I want only what's new to be highlighted and back in stock."* The product turns on one card being visibly different from its neighbours; decorating every card destroys that. **This is the single largest departure from the reference.** |
| Cut-out product floating on the tinted card, occasionally breaking the card bounds, soft shadow grounding | Product image **contained** in a fixed neutral well, never cropped, never breaking bounds, no shadow | Skincare brands ship cut-out PNGs on transparent backgrounds. Portuguese retailers ship whatever their CMS holds — 90px thumbnails, letterboxed banners, JPEG mush. A floating cut-out is a luxury of controlled imagery. The fixed well is the mechanism that lets an inconsistent feed survive. See `DESIGN.md` § Shapes. |
| Cards of uneven height | Fixed geometry, identical across all four card states, two-line clamped titles | A scanning eye at arm's length should only have to notice colour and frame. Uneven heights add a second variable to a glance that has to be instant. |
| Category filter as a plain text row with a dot marking the active item | Two-level series → set filter sheet, plus a persistent filter state strip on the feed | A plain text row works for six skincare categories. It does not work for 161 Pokémon expansions. See `EXPERIENCE.md` § Information Architecture. |
| Detail screen: full-bleed soft gradient wash background | Not adopted as a gradient. Product detail keeps the neutral page surface. | A gradient wash is decorative colour, and colour in this system means state. |

## Dropped

| Observation | Why |
|---|---|
| Personalised home feed ("Good Morning! Olivia Charlotte.") | The brief defers accounts and per-user preferences; v1 is operator-level configuration and all users see the same feed. No personalisation surface exists. |
| Quantity stepper on the detail screen | The app never touches quantity, basket or checkout. It hands off at the retailer boundary. Automatic add-to-basket is explicitly out of scope in the brief. |
| Price and CTA pinned in a rounded bottom container on detail | Superseded: on product detail the CTA sits with the **affiliate disclosure in the same glance**, which is a hard product constraint the reference has no equivalent of. |
| The basket glyph in the CTA circle | Replaced with an outbound-arrow glyph. A basket icon would promise something the app deliberately does not do. |

## Qualitative ideas surfaced and not carried

- **"Neat"** — the operator's one-word brief for the reference. Not a token, so it cannot be captured
  in `DESIGN.md` frontmatter. It is carried as the constant-geometry rule, the fixed image well, and
  the ban on decorating the calm base. If a future change makes the feed look busy, this is the
  standard it has failed.
- **The reference's browse-and-shop *pace*** — roughly two products per screen. The app runs denser
  (two-up, smaller cards, infinite scroll) at the operator's explicit request. The calm is preserved
  through restraint in colour and hierarchy rather than through low density. This was the original
  unresolved tension in the memlog, resolved as "calm base, loud exception".

## Outstanding

**The original asset is still not on disk.** `imports/` holds extracted notes only. The notes are one
reading of the image; anything ambiguous in them cannot be checked against the source. The operator
should drop the image file into `imports/`.

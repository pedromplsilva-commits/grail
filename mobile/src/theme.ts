/**
 * DESIGN.md tokens, transcribed.
 *
 * DESIGN.md is the spine and wins over any mock on conflict. Values here are copied from its
 * frontmatter rather than re-derived from the HTML prototype in `web/`, so when the two disagree
 * this file follows the spine.
 *
 * Light only for now. DESIGN.md defines a full dark palette and it is deliberately not implemented
 * yet — `app.json` pins `userInterfaceStyle` to light so the app is honestly light rather than
 * half-themed.
 *
 * `textMuted`, `stockGone` and `alertBadge` all changed on 2026-10-01 to clear WCAG AA —
 * DESIGN.md Open Questions 1–4. They read as near-identical greys because AA is a floor and each
 * hits it; the hierarchy they used to carry is now carried by weight and size. Do not lighten them
 * back toward the mock values.
 *
 * Type scale note: DESIGN.md states sizes in px and React Native's unitless sizes are density-
 * independent points, which is the same thing on the phones this targets. Values transfer 1:1.
 * `letterSpacing` is em in DESIGN.md and points in RN, so it is multiplied by the font size.
 */

export const color = {
  page: '#F7F8FC',
  card: '#FFFFFF',
  cardDemoted: '#EDF0F7',
  imageWell: '#FFFFFF',
  imageWellDemoted: '#E4E8F0',
  priceContainer: '#EDF0F7',

  textHeading: '#14161C',
  textBody: '#3E4453',
  textMuted: '#686E7D',
  groupHeader: '#5B6274',

  accentAction: '#14161C',
  accentActionInk: '#FFFFFF',

  alertLoudSurface: '#FFCB05',
  alertLoudInk: '#1A1400',
  alertBadge: '#E91515',
  alertBadgeInk: '#FFFFFF',

  stockAvailable: '#12A150',
  stockGone: '#686C75',

  borderChip: '#E2E6EF',
  borderTag: '#DBE0EA',
  borderControl: '#D3D8E3',
  borderSlot: '#C7CDDA',
  dividerRow: '#F1F3F8',
} as const;

export const rounded = { sm: 8, md: 11, lg: 15, xl: 20, xxl: 22, full: 9999 } as const;

export const space = { 1: 4, 2: 8, 3: 10, 4: 12, 5: 16 } as const;

/** Accessibility Floor: nothing interactive is smaller than this, measured as the hit area. */
export const MIN_TAP = 44;

const em = (size: number, value: number) => size * value;

export const type = {
  screenTitle: { fontSize: 26, fontWeight: '800', letterSpacing: em(26, -0.035) },
  screenSubtitle: { fontSize: 11, fontWeight: '600' },
  sheetTitle: { fontSize: 19, fontWeight: '800', letterSpacing: em(19, -0.03) },
  sheetSubtitle: { fontSize: 10, fontWeight: '600' },
  collectionName: { fontSize: 15.5, fontWeight: '800', letterSpacing: em(15.5, -0.028), lineHeight: 15.5 * 1.1 },
  collectionMeta: { fontSize: 8.5, fontWeight: '700', letterSpacing: em(8.5, 0.075) },
  cardTitle: { fontSize: 11.5, fontWeight: '700', lineHeight: 11.5 * 1.26, letterSpacing: em(11.5, -0.008) },
  price: { fontSize: 11, fontWeight: '800', letterSpacing: em(11, -0.01) },
  statePill: { fontSize: 8.5, fontWeight: '800', letterSpacing: em(8.5, 0.13) },
  ribbon: { fontSize: 9, fontWeight: '800', letterSpacing: em(9, 0.11) },
  statusNote: { fontSize: 9.5, fontWeight: '600' },
  shopTag: { fontSize: 8.5, fontWeight: '700', letterSpacing: em(8.5, 0.02) },
  rowTitle: { fontSize: 13, fontWeight: '700', letterSpacing: em(13, -0.018) },
  rowMeta: { fontSize: 9, fontWeight: '700', letterSpacing: em(9, 0.06) },
  buttonPrimary: { fontSize: 14, fontWeight: '800', letterSpacing: em(14, -0.01) },
} as const;

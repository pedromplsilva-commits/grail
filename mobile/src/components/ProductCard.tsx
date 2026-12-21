/**
 * The product card, in its four states: NEW, BACK IN STOCK, in stock, out of stock.
 *
 * **A card is a product, not a listing** (operator decision 2026-10-06). It shows the cheapest
 * price you can actually pay and **how many shops have it, never which** — the retailer name was
 * removed from the card on 2026-10-06. Which shop to buy from is a choice made on the detail
 * screen, against a list, with every price visible.
 *
 * **The whole card goes to detail, and nothing here leaves the app.** EXPERIENCE.md § Surfaces used
 * to reach product detail from "card tap" and the retailer from "the deep-link CTA only", so this
 * component carried both — a body press target and a circular CTA beside it. The CTA is gone: a
 * merged card has no one URL to open, and picking a default would be picking where the user spends
 * their money. The outbound tap now lives on the retailer rows in `app/product/[key].tsx`, which is
 * the first place in the app where the choice is actually informed.
 *
 * That also retires the sibling-not-nested arrangement this file used to need. With one press
 * target there is one accessibility element, which is what VoiceOver wanted all along.
 *
 * **Geometry is identical across all four states.** DESIGN.md requires it, so the BACK IN STOCK
 * ribbon overlays the image well rather than adding a row above it. The approved mock adds the row
 * and grows that card by ~21px; measured against the spine that is a mock defect, and this renders
 * the spine.
 */

import { Image } from 'expo-image';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FeedItem } from '../api';
import { euro, shopCount, since, type Loud } from '../format';
import { color, rounded, space, type } from '../theme';

type Props = { item: FeedItem; loud: Loud; now: number; onOpen: (key: string) => void };

/** Spoken state, leading. A screen reader reaches the state before the product name, not after. */
function spokenLabel(item: FeedItem, loud: Loud, now: number): string {
  const state =
    loud?.kind === 'new'
      ? 'New listing.'
      : loud?.kind === 'back'
        ? `Back in stock ${since(loud.at, now)} ago.`
        : item.stock === 'in-stock'
          ? 'In stock.'
          : 'Out of stock.';
  const price =
    item.priceEur === undefined ? '' : ` ${item.offers.length > 1 ? 'From ' : ''}${euro(item.priceEur)}.`;
  return `${state} ${item.title}. ${shopCount(item)}.${price}`;
}

function ProductCardImpl({ item, loud, now, onOpen }: Props) {
  const gone = item.stock !== 'in-stock';
  const isNew = loud?.kind === 'new';
  const isBack = loud?.kind === 'back';

  return (
    <Pressable
      style={[s.card, isNew && s.cardNew, isBack && s.cardBack, gone && !isNew && !isBack && s.cardGone]}
      onPress={() => onOpen(item.key)}
      accessibilityRole="button"
      accessibilityLabel={spokenLabel(item, loud, now)}
      accessibilityHint="Opens product details"
    >
      <View style={s.body}>
        <View style={[s.well, isNew && s.wellOnLoud, gone && !isNew && !isBack && s.wellGone]}>
          {item.imageUrl ? (
            <Image
              source={{ uri: item.imageUrl }}
              style={[s.image, gone && s.imageGone]}
              contentFit="contain"
              transition={120}
              accessibilityIgnoresInvertColors
            />
          ) : (
            // No card-back placeholder asset exists yet, so the well stays deliberately empty rather
            // than shipping a stand-in that would read as a real product image.
            <View style={s.fallback} />
          )}

          {isBack ? (
            <View style={s.ribbon} accessibilityElementsHidden importantForAccessibility="no">
              <Text style={s.ribbonText}>BACK IN STOCK</Text>
            </View>
          ) : null}

          {isNew ? (
            <View style={s.badge} accessibilityElementsHidden importantForAccessibility="no">
              <Text style={s.badgeText}>NEW</Text>
            </View>
          ) : null}
        </View>

        <View style={s.statusRow} accessibilityElementsHidden importantForAccessibility="no">
          {gone ? (
            <View style={s.gonePill}>
              <Text style={s.gonePillText}>OUT OF STOCK</Text>
            </View>
          ) : (
            <>
              <View style={s.dot} />
              <Text style={s.statusText}>{isBack ? `Back ${since(loud.at, now)} ago` : 'In stock'}</Text>
            </>
          )}
        </View>

        <Text
          style={[s.title, gone && s.titleGone]}
          numberOfLines={2}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          {item.title}
        </Text>

        <View style={s.tag}>
          <Text style={[s.tagText, gone && s.tagTextGone]}>{shopCount(item)}</Text>
        </View>
      </View>

      {/*
        Everything below is hidden from the reader: `spokenLabel` already says the price and the
        shop count, and announcing them twice would be the card repeating itself.
      */}
      <View style={s.footer} accessibilityElementsHidden importantForAccessibility="no">
        <View style={s.priceBox}>
          <Text style={[s.price, gone && s.priceGone]}>
            {item.priceEur === undefined ? '—' : euro(item.priceEur)}
          </Text>
        </View>

        {/*
          "From" only when there is more than one price behind it. On a single-shop product it would
          imply a cheaper one exists somewhere, which is the opposite of what the card knows.
        */}
        {item.offers.length > 1 && item.priceEur !== undefined ? (
          <Text style={[s.from, gone && s.fromGone]}>from</Text>
        ) : null}

        <View style={s.spacer} />
        <Text style={[s.chevron, gone && s.chevronGone]}>›</Text>
      </View>
    </Pressable>
  );
}

export const ProductCard = memo(ProductCardImpl);

const WELL_HEIGHT = 72;

const s = StyleSheet.create({
  card: {
    // Two per row, which DESIGN.md fixes. `flex: 1` would be wrong here: it sets a basis of 0, and
    // a zero-basis item never overflows the line, so every card in a section would pack onto one.
    // A 40% basis makes a third card overflow and wrap, and the grow puts the slack back so the
    // pair fills the row exactly, gap included — without hardcoding a width against the gutter.
    flexGrow: 1,
    flexBasis: '40%',
    backgroundColor: color.card,
    borderRadius: rounded.xl,
    borderWidth: 1,
    borderColor: color.borderChip,
    padding: space[4],
    gap: space[2],
  },
  // Carries the gap the card used to own between its own children. The card keeps the other half
  // of that gap, between this block and the footer, so spacing is unchanged.
  body: { gap: space[2] },
  cardNew: { backgroundColor: color.alertLoudSurface, borderColor: color.alertLoudSurface },
  cardBack: { borderColor: color.alertLoudSurface },
  cardGone: { backgroundColor: color.cardDemoted, borderColor: color.borderTag },

  well: {
    height: WELL_HEIGHT,
    borderRadius: rounded.md,
    backgroundColor: color.imageWell,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  wellOnLoud: { backgroundColor: color.card },
  wellGone: { backgroundColor: color.imageWellDemoted },
  image: { width: '100%', height: '100%' },
  // Greyscale is not available as a style, so the demotion is carried by opacity plus the demoted
  // well behind it. DESIGN.md asks for a drained image, not a hidden one.
  imageGone: { opacity: 0.45 },
  fallback: { width: 34, height: 44, borderRadius: rounded.sm, borderWidth: 1.5, borderColor: color.borderSlot, opacity: 0.6 },

  ribbon: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: color.alertLoudSurface,
    paddingVertical: 3,
    alignItems: 'center',
  },
  ribbonText: { ...type.ribbon, color: color.alertLoudInk },

  badge: {
    position: 'absolute',
    top: space[1],
    right: space[1],
    backgroundColor: color.alertBadge,
    borderRadius: rounded.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { ...type.statePill, color: color.alertBadgeInk },

  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 14 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.stockAvailable },
  statusText: { ...type.statusNote, color: color.textBody },
  gonePill: {
    borderWidth: 1,
    borderColor: color.borderControl,
    borderRadius: rounded.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  gonePillText: { ...type.statePill, color: color.stockGone },

  // Fixed height for exactly two lines, so a one-line title does not shorten the card and break the
  // identical-geometry rule.
  title: { ...type.cardTitle, color: color.textHeading, height: type.cardTitle.lineHeight * 2 },
  titleGone: { color: color.stockGone },

  tag: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: color.borderTag,
    borderRadius: rounded.sm,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  tagText: { ...type.shopTag, color: color.textMuted },
  tagTextGone: { color: color.stockGone },

  // `minHeight` holds the row at the height the circular CTA used to give it, so removing the CTA
  // did not quietly shorten every card and break the identical-geometry rule against the mocks.
  footer: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30 },
  priceBox: {
    backgroundColor: color.priceContainer,
    borderRadius: rounded.sm,
    paddingHorizontal: space[2],
    paddingVertical: 5,
  },
  price: { ...type.price, color: color.textHeading },
  priceGone: { color: color.stockGone, textDecorationLine: 'line-through' },
  from: { ...type.shopTag, color: color.textMuted },
  fromGone: { color: color.stockGone },

  spacer: { flex: 1 },
  // Not a control — the whole card is the control. This is the affordance saying so.
  chevron: { color: color.accentAction, fontSize: 20, fontWeight: '600', lineHeight: 22 },
  chevronGone: { color: color.stockGone },
});

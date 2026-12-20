import Feather from "@expo/vector-icons/Feather";
import { useEffect, useState } from "react";
import { useIsFocused } from "expo-router";
import { Animated, Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "@/components/ds";
import { getMessages, useMessages } from "@/i18n/messages";
import { useMotionReduced } from "@/motion/preferences";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useGuides } from "@/features/guides/context";
import { usePartnerPreview } from "./PartnerPreviewProvider";
import { OfferSurfaceContext, useOfferSurface } from "./context";
import { offerCounts } from "./offer-counts";
import type { CountSurface } from "./counts";
import { PartnerArtwork } from "./PartnerArtwork";
import { BrandBackdrop, BrandImage, BrandMark, SponsoredChip, useOfferLook } from "./OfferVisuals";
import { asHouse, houseSlide, HouseBanner, HouseBar, isHouseId, type HousePromo } from "./house";
import { initialPlacements, nextIndex, placementOffers, placementReason, sponsorLabel, type PartnerOffer, type PlacementId, type PlacementPosition } from "./model";

/** The partner offer after `index`, skipping OneLedger's own promotions (a pair of squares is always two partners). */
function nextPartner(offers: PartnerOffer[], index: number): PartnerOffer | undefined {
  for (let step = 1; step < offers.length; step++) {
    const offer = offers[(index + step) % offers.length];
    if (offer && !asHouse(offer)) return offer;
  }
  return undefined;
}

export function PartnerPreviewNotice() {
  const { mode } = usePartnerPreview();
  const m = useMessages().growth.partners;
  if (mode === "live") return null;
  return <Text variant="caption" color="textMuted">{m.previewNotice}</Text>;
}
const hint = (offer: PartnerOffer) => getMessages().growth.partners.sponsoredSee(offer.brand);
const CtaPill = ({ look, label = getMessages().growth.partners.viewOffer, small = false }: { look: ReturnType<typeof useOfferLook>; label?: string; small?: boolean }) => <View style={{ alignSelf: "flex-start", backgroundColor: look.pill, borderRadius: 999, height: small ? 32 : 40, paddingHorizontal: small ? 12 : 16, flexDirection: "row", alignItems: "center", gap: 5 }}>
  <Text variant="label" style={{ color: look.pillText, fontWeight: "600", fontSize: small ? 13 : 14 }}>{label}</Text><Feather name="arrow-up-right" size={small ? 14 : 16} color={look.pillText}/>
</View>;

/** The taller card. A brand's own 4:5 banner when it has one; otherwise the brand's colours, logo and headline. */
export function PartnerOfferCard({ offer, compact = false, variant = "banner", onDismiss }: { offer: PartnerOffer; compact?: boolean; variant?: "banner" | "tile"; onDismiss?: () => void }) {
  const look = useOfferLook(offer);
  const { openOffer } = usePartnerPreview();
  const m = useMessages().growth.partners;
  const surface = useOfferSurface();
  const styles = useStyles();
  const tile = variant === "tile";
  const { width, fontScale } = useWindowDimensions();
  const stacked = !tile && (width < 350 || fontScale >= 1.3);
  const generated = <>
    <BrandBackdrop look={look}/>
    <View style={styles.header}>
      <View style={styles.brand}>
        {look.branded ? <BrandMark offer={offer} size={36} look={look}/> : null}
        <Text variant="caption" style={[styles.disclosure, { color: look.fgMuted }]}>{sponsorLabel(offer)}</Text>
        <Text variant="label" style={[styles.white, { color: look.fg }]}>{offer.brand}</Text>
      </View>
      {onDismiss ? <Pressable accessibilityRole="button" accessibilityLabel={m.dismissHome} onPress={onDismiss} style={({ pressed }) => [styles.close, { opacity: pressed ? 0.6 : 1 }]}><Feather name="x" size={18} color={look.fg}/></Pressable> : null}
    </View>
    {look.branded ? null : <View pointerEvents="none" style={tile ? styles.tileArt : stacked ? styles.stackedArt : styles.art}><PartnerArtwork category={offer.category} size={tile ? 92 : 118}/></View>}
    <View style={[tile ? styles.tileCopy : styles.copy, look.branded && { paddingRight: 0, paddingTop: tile ? 12 : 0 }, stacked && { paddingRight: 0 }]}>
      <Text variant="heading" style={[styles.headline, { color: look.fg }, compact && { fontSize: 19, lineHeight: 25 }, tile && { fontSize: 18, lineHeight: 24 }]}>{offer.title}</Text>
      <Text variant="label" style={[styles.benefit, { color: look.fgMuted }]}>{offer.benefit}</Text>
    </View>
    <CtaPill look={look}/>
  </>;
  if (offer.assets?.tall && !tile) {
    return <Pressable testID="partner-banner" accessibilityRole="button" accessibilityLabel={m.viewOffer} accessibilityHint={hint(offer)} onPress={() => openOffer(offer, surface)} style={({ pressed }) => [styles.tallImage, { backgroundColor: look.end, opacity: pressed ? 0.92 : 1 }]}>
      <BrandImage uri={offer.assets.tall} label={`${offer.brand}: ${offer.title}`} fallback={<View style={[StyleSheet.absoluteFill, styles.card]}>{generated}</View>}/>
      <View style={{ position: "absolute", left: 12, top: 12 }}><SponsoredChip offer={offer}/></View>
    </Pressable>;
  }
  return <Pressable testID={`partner-${variant}`} accessibilityRole="button" accessibilityLabel={m.viewOffer} accessibilityHint={hint(offer)} onPress={() => openOffer(offer, surface)} style={({ pressed }) => [styles.card, { backgroundColor: look.end, opacity: pressed ? 0.92 : 1 }]}>
    {generated}
  </Pressable>;
}

/** Medium-widget proportions (about 2.1 : 1). The main banner. The whole banner opens the offer sheet. */
export function PartnerWideCard({ offer, onDismiss }: { offer: PartnerOffer; onDismiss?: () => void }) {
  const look = useOfferLook(offer);
  const { openOffer } = usePartnerPreview();
  const m = useMessages().growth.partners;
  const surface = useOfferSurface();
  const styles = useStyles();
  const generated = <>
    <BrandBackdrop look={look}/>
    {look.branded
      ? <View pointerEvents="none" style={styles.wideMark}><BrandMark offer={offer} size={84} look={look}/></View>
      : <View pointerEvents="none" style={styles.wideArt}><PartnerArtwork category={offer.category} size={104}/></View>}
    <View style={styles.wideCopy}>
      <Text variant="caption" style={[styles.disclosure, { color: look.fgMuted }]} numberOfLines={1}>{sponsorLabel(offer)} · {offer.brand}</Text>
      <Text variant="heading" numberOfLines={3} style={[styles.wideHeadline, { color: look.fg }]}>{offer.title}</Text>
      <CtaPill look={look} small/>
    </View>
  </>;
  return <Pressable testID="partner-wide" accessibilityRole="button" accessibilityLabel={m.viewOffer} accessibilityHint={hint(offer)} onPress={() => openOffer(offer, surface)} style={({ pressed }) => [styles.wide, { backgroundColor: look.end, opacity: pressed ? 0.92 : 1 }]}>
    {offer.assets?.wide ? <><BrandImage uri={offer.assets.wide} label={`${offer.brand}: ${offer.title}`} fallback={generated}/><View style={{ position: "absolute", left: 12, bottom: 12 }}><SponsoredChip offer={offer}/></View></> : generated}
    {onDismiss ? <Pressable accessibilityRole="button" accessibilityLabel={m.dismissHome} onPress={onDismiss} hitSlop={6} style={({ pressed }) => [styles.wideClose, { opacity: pressed ? 0.6 : 1 }]}><Feather name="x" size={16} color="rgb(255,255,255)"/></Pressable> : null}
  </Pressable>;
}

/**
 * Home's banner: about half the wide card's height, so an offer never takes over the page. It
 * grows with large text instead of clipping. A brand's wide artwork is made for the taller shape
 * and would be cropped here, so only its slim bar image is used. The fill is one flat brand
 * colour: the card's gradient drawing leaves a darker band across a box this short.
 */
export function PartnerSlimCard({ offer, onDismiss }: { offer: PartnerOffer; onDismiss?: () => void }) {
  const look = useOfferLook(offer);
  const { openOffer } = usePartnerPreview();
  const m = useMessages().growth.partners;
  const surface = useOfferSurface();
  const styles = useStyles();
  const generated = <>
    <View style={{ flex: 1, gap: 2 }}>
      <Text variant="caption" style={[styles.disclosure, { color: look.fgMuted }]} numberOfLines={1}>{sponsorLabel(offer)} · {offer.brand}</Text>
      <Text variant="label" numberOfLines={2} style={[styles.slimHeadline, { color: look.fg }]}>{offer.title}</Text>
    </View>
    {look.branded ? <View pointerEvents="none"><BrandMark offer={offer} size={40} look={look}/></View> : <Feather name="arrow-up-right" size={20} color={look.fg}/>}
  </>;
  const image = offer.assets?.bar;
  return <View>
    <Pressable testID="partner-slim" accessibilityRole="button" accessibilityLabel={m.viewOffer} accessibilityHint={hint(offer)} onPress={() => openOffer(offer, surface)} style={({ pressed }) => [styles.slim, image && styles.barImage, onDismiss && !image && styles.slimDismissable, { backgroundColor: look.start, opacity: pressed ? 0.92 : 1 }]}>
      {image ? <><BrandImage uri={image} label={`${offer.brand}: ${offer.title}`} fallback={generated}/><View style={{ position: "absolute", left: 8, bottom: 6 }}><SponsoredChip offer={offer} compact/></View></> : generated}
    </Pressable>
    {onDismiss ? <Pressable accessibilityRole="button" accessibilityLabel={m.dismissHome} onPress={onDismiss} hitSlop={8} style={({ pressed }) => [styles.wideClose, { opacity: pressed ? 0.6 : 1 }]}><Feather name="x" size={16} color="rgb(255,255,255)"/></Pressable> : null}
  </View>;
}

/** Small-widget proportions (1 : 1). Shown as a pair, each half the width. The whole card opens the offer sheet. */
export function PartnerSquareCard({ offer }: { offer: PartnerOffer }) {
  const look = useOfferLook(offer);
  const { openOffer } = usePartnerPreview();
  const m = useMessages().growth.partners;
  const surface = useOfferSurface();
  const styles = useStyles();
  const generated = <>
    <BrandBackdrop look={look} rings={false}/>
    {look.branded
      ? <View pointerEvents="none" style={{ alignSelf: "flex-start" }}><BrandMark offer={offer} size={40} look={look}/></View>
      : <View pointerEvents="none" style={styles.squareArt}><PartnerArtwork category={offer.category} size={72}/></View>}
    <Text variant="caption" style={[styles.disclosure, { color: look.fgMuted }]} numberOfLines={1}>{look.branded ? m.sponsored : sponsorLabel(offer)}</Text>
    <View style={{ flex: 1 }}/>
    <Text variant="label" numberOfLines={3} style={[styles.squareHeadline, { color: look.fg }]}>{offer.title}</Text>
    <Text variant="caption" numberOfLines={1} style={[styles.disclosure, { color: look.fgMuted }]}>{offer.brand}</Text>
  </>;
  return <Pressable testID="partner-square" accessibilityRole="button" accessibilityLabel={m.viewOffer} accessibilityHint={hint(offer)} onPress={() => openOffer(offer, surface)} style={({ pressed }) => [styles.square, { backgroundColor: look.end, opacity: pressed ? 0.92 : 1 }]}>
    {offer.assets?.square ? <><BrandImage uri={offer.assets.square} label={`${offer.brand}: ${offer.title}`} fallback={generated}/><View style={{ position: "absolute", left: 8, bottom: 8, right: 8 }}><SponsoredChip offer={offer} compact/></View></> : generated}
  </Pressable>;
}

/** The slim strip. A brand's own bar image, or one built from its logo, colour and headline. */
export function PartnerOfferBar({ offer }: { offer: PartnerOffer }) {
  const look = useOfferLook(offer);
  const { openOffer } = usePartnerPreview();
  const m = useMessages().growth.partners;
  const surface = useOfferSurface();
  const styles = useStyles();
  const generated = <>
    <BrandBackdrop look={look} rings={false}/>
    {look.branded ? <BrandMark offer={offer} size={36} look={look}/> : <View pointerEvents="none" style={{ marginVertical: -6 }}><PartnerArtwork category={offer.category} size={52}/></View>}
    <View style={{ flex: 1, gap: 1 }}><Text variant="caption" style={[styles.disclosure, { color: look.fgMuted }]}>{sponsorLabel(offer)} · {offer.brand}</Text><Text variant="label" numberOfLines={1} style={[styles.white, { color: look.fg, fontWeight: "600" }]}>{offer.title}</Text></View>
    <Feather name="arrow-up-right" size={18} color={look.fg}/>
  </>;
  const image = offer.assets?.bar;
  return <Pressable testID="partner-bar" accessibilityRole="button" accessibilityLabel={m.viewOffer} accessibilityHint={hint(offer)} onPress={() => openOffer(offer, surface)} style={({ pressed }) => [styles.bar, image && styles.barImage, { backgroundColor: look.end, opacity: pressed ? 0.92 : 1 }]}>
    {image ? <><BrandImage uri={image} label={`${offer.brand}: ${offer.title}`} fallback={generated}/><View style={{ position: "absolute", right: 8, bottom: 6 }}><SponsoredChip offer={offer} compact/></View></> : generated}
  </Pressable>;
}

/**
 * One placement, driven by Partner Placement Settings: static card or auto-rotating carousel.
 * Rotation pauses while `paused` (typing/submitting), when the user prefers reduced motion, and on the last creative if not looping.
 */
/**
 * One placement. `house` adds OneLedger's own promotion (such as Invite friends) to the rotation: it shows even
 * when partner delivery is off, is never counted, and is hidden only when the platform switches the placement off.
 * `style` frames the spot (an inset, a top margin); nothing is drawn when there is no spot.
 */
export function PartnerPlacement({ id, ready = true, paused = false, blockedBy = null, slot, style, slim = false, house = null }: { slim?: boolean; id: PlacementId; ready?: boolean; paused?: boolean; blockedBy?: string | null; slot?: PlacementPosition; style?: StyleProp<ViewStyle>; house?: HousePromo | null }) {
  const { state, today, dismissHome, mode, catalog } = usePartnerPreview();
  const m = useMessages().growth.partners;
  const guides = useGuides();
  const { colors } = useTheme();
  const styles = useStyles();
  // A server without this placement yet still gets the app's default for it.
  const config = state.placements[id] ?? initialPlacements()[id];
  const partnerOffers = mode === "off" || !state.placements[id] ? [] : placementOffers(state, id, today, catalog);
  const offers = house && config.enabled ? [...partnerOffers, houseSlide(house)] : partnerOffers;
  const partnerOnly = offers.filter(offer => !asHouse(offer));
  const count = offers.length;
  const [index, setIndex] = useState(0);
  const reduceMotion = useMotionReduced();
  const [fade] = useState(() => new Animated.Value(1));
  const rotates = config.mode === "carousel" && count > 1 && !paused && !reduceMotion;
  const current = Math.min(index, Math.max(count - 1, 0));
  useEffect(() => {
    if (!rotates) return;
    const timer = setTimeout(() => {
      Animated.timing(fade, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => {
        setIndex(nextIndex(current, count, config.loop));
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      });
    }, config.intervalSec * 1000);
    return () => clearTimeout(timer);
  }, [rotates, current, count, config.loop, config.intervalSec, fade]);
  const shownHouse = !!offers[current] && !!asHouse(offers[current]);
  const shownIds = mode === "live" && count && !shownHouse ? [offers[current]?.id, config.format === "square" && partnerOnly.length > 1 ? nextPartner(offers, current)?.id : undefined].filter((x): x is string => !!x && !isHouseId(x)).join(",") : "";
  // Counted only while this screen is in front and the placement really shows here (slot matches, nothing blocks it).
  const focused = useIsFocused();
  const visible = focused && !!shownIds && !(slot && config.position !== slot) && !guides?.active && ready;
  useEffect(() => { if (visible) for (const offerId of shownIds.split(",")) offerCounts.view(offerId, id); }, [visible, shownIds, id]);
  // A screen with a top and a bottom slot shows the placement only where the platform put it.
  if (slot && config.position !== slot) return null;
  // Customers get a live placement only from the platform; the "why is nothing here" notes are for design review only.
  if (mode === "off" && !house) return null;
  // Design-preview aid: when the preview is on, never fail silently; say why nothing is shown.
  const why = guides?.active ? m.guideOpen : !count && mode === "off" ? "Nothing to show" : !count ? (placementReason(state, id, today) ?? m.noEligible) : !ready ? (blockedBy ?? m.notLoaded) : null;
  if (why) return mode === "preview" && config.enabled ? <View testID={`partner-${id}-waiting`} style={[style, { gap: 2, padding: 12, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: colors.borderStrong }]}><Text variant="caption" color="textMuted">{m.waiting}</Text><Text variant="caption" color="textMuted">{m.hiddenNote(why)}</Text></View> : null;
  const format = config.format;
  const first = offers[current];
  const second = nextPartner(offers, current) ?? first;
  const promo = asHouse(first);
  // "square" is a pair when there are two creatives to show; a lone creative (or "half") is one half-width square.
  const pair = format === "square" && partnerOnly.length > 1;
  const single = format === "half" || (format === "square" && partnerOnly.length <= 1);
  const dots = config.mode === "carousel" && count > 1 ? <View style={styles.dots} accessibilityLabel={m.offerOf(current + 1, count)}>{offers.map((offer, i) => <Pressable key={offer.id} accessibilityRole="button" accessibilityLabel={m.showOffer(i + 1, count)} hitSlop={10} onPress={() => setIndex(i)} style={[styles.dot, { backgroundColor: i === current ? colors.accent : colors.borderStrong, width: i === current ? 18 : 6 }]}/>)}</View> : null;
  return <OfferSurfaceContext.Provider value={id}><View testID={id === "home" ? "partner-home-placement" : `partner-${id}-placement`} style={[style, { gap: 6 }]}>
    {format === "bar" || promo ? null : <PartnerPreviewNotice/>}
    <Animated.View style={{ opacity: fade }}>
      {promo ? (format === "bar" ? <HouseBar promo={promo}/> : <HouseBanner promo={promo}/>)
        : format === "bar" ? <PartnerOfferBar offer={first}/>
        : format === "tall" ? <PartnerOfferCard offer={first} compact onDismiss={id === "home" ? dismissHome : undefined}/>
        : single ? <View style={{ flexDirection: "row" }}><View style={{ width: "50%", paddingRight: 5 }}><PartnerSquareCard offer={first}/></View></View>
        : pair ? <View style={{ flexDirection: "row", gap: 10 }}><View style={{ flex: 1 }}><PartnerSquareCard offer={first}/></View><View style={{ flex: 1 }}><PartnerSquareCard offer={second}/></View></View>
        : slim ? <PartnerSlimCard offer={first} onDismiss={id === "home" ? dismissHome : undefined}/>
        : <PartnerWideCard offer={first} onDismiss={id === "home" ? dismissHome : undefined}/>}
    </Animated.View>
    {dots}
  </View></OfferSurfaceContext.Provider>;
}
/** Counts the listed offers as shown on a screen that is not a placement (the Offers list). Renders nothing. */
export function OfferViewCounter({ offerIds, surface = "offers" }: { offerIds: string[]; surface?: CountSurface }) {
  const { mode } = usePartnerPreview();
  const focused = useIsFocused();
  const key = mode === "live" && focused ? offerIds.join(",") : "";
  useEffect(() => { if (key) for (const offerId of key.split(",")) offerCounts.view(offerId, surface); }, [key, surface]);
  return null;
}
export function PartnerHomePlacement({ ready, blockedBy, style }: { ready: boolean; blockedBy?: string | null; style?: StyleProp<ViewStyle> }) { return <PartnerPlacement id="home" slim ready={ready} blockedBy={blockedBy} style={style}/>; }
const useStyles = makeStyles(colors => StyleSheet.create({
  card: { borderRadius: 24, borderCurve: "continuous", overflow: "hidden", padding: 20, gap: 16, flexGrow: 1 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8, zIndex: 1 },
  brand: { flex: 1, gap: 3 },
  white: { color: colors.onSolid, fontSize: 13, lineHeight: 18 },
  disclosure: { color: colors.partnerOnMuted, fontSize: 11, lineHeight: 16 },
  close: { width: 44, height: 44, marginTop: -10, marginRight: -10, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  art: { position: "absolute", right: -5, top: 83 },
  tileArt: { position: "absolute", right: 3, top: 78 },
  stackedArt: { alignSelf: "flex-end", marginVertical: -8 },
  copy: { paddingRight: 88, gap: 8 },
  tileCopy: { paddingTop: 102, gap: 8 },
  headline: { color: colors.onSolid, fontSize: 21, lineHeight: 27 },
  benefit: { color: colors.partnerOnMuted, fontSize: 13, lineHeight: 19 },
  wide: { aspectRatio: 2.14, borderRadius: 22, borderCurve: "continuous", overflow: "hidden", padding: 16, flexDirection: "row" },
  wideArt: { position: "absolute", right: 6, bottom: 10 },
  wideMark: { position: "absolute", right: 16, top: 0, bottom: 0, justifyContent: "center" },
  wideCopy: { flex: 1, maxWidth: "66%", justifyContent: "space-between", gap: 6 },
  wideHeadline: { color: colors.onSolid, fontSize: 18, lineHeight: 23 },
  wideCta: { alignSelf: "flex-start", backgroundColor: colors.onSolid, borderRadius: 16, height: 32, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 },
  wideClose: { position: "absolute", top: 6, right: 6, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.18)" },
  slim: { minHeight: 78, borderRadius: 18, borderCurve: "continuous", overflow: "hidden", paddingHorizontal: 14, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  slimDismissable: { paddingRight: 46 },
  slimHeadline: { color: colors.onSolid, fontSize: 15, lineHeight: 20, fontWeight: "600" },
  square: { aspectRatio: 1, borderRadius: 22, borderCurve: "continuous", overflow: "hidden", padding: 14 },
  squareArt: { position: "absolute", right: 2, top: 18 },
  squareHeadline: { color: colors.onSolid, fontSize: 14, lineHeight: 18, fontWeight: "600" },
  tallImage: { aspectRatio: 0.8, borderRadius: 24, borderCurve: "continuous", overflow: "hidden" },
  barImage: { aspectRatio: 1200 / 188, minHeight: 0, padding: 0 },
  bar: { borderRadius: 18, borderCurve: "continuous", overflow: "hidden", minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  dots: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5, minHeight: 14 },
  dot: { height: 6, borderRadius: 3 },
  cta: { alignSelf: "flex-start", backgroundColor: colors.onSolid, borderRadius: 22, minHeight: 44, paddingHorizontal: 15, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
}));

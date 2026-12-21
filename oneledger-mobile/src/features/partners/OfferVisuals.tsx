import { useId, useState, type ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { useTheme } from "@/theme/ThemeProvider";
import { initialOf, offerLook, type OfferLook } from "./brand";
import { PartnerArtwork } from "./PartnerArtwork";
import { sponsorLabel, type PartnerOffer } from "./model";

/** The colours an offer is drawn in: the advertiser's own, else the category palette. */
export function useOfferLook(offer: PartnerOffer): OfferLook {
  const { colors } = useTheme();
  const category = {
    Connectivity: [colors.partnerConnectivityStart, colors.partnerConnectivityEnd],
    Learning: [colors.partnerLearningStart, colors.partnerLearningEnd],
    Banking: [colors.partnerBankingStart, colors.partnerBankingEnd],
  }[offer.category];
  return offerLook(offer, { start: category[0], end: category[1], muted: colors.partnerOnMuted, onSolid: colors.onSolid, ctaText: colors.onSolid });
}

export function BrandBackdrop({ look, rings = true }: { look: OfferLook; rings?: boolean }) {
  const id = `bd-${useId().replace(/:/g, "")}`;
  return <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} accessible={false} pointerEvents="none">
    <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="0.9"><Stop stopColor={look.start}/><Stop offset="0.5" stopColor={look.start}/><Stop offset="1" stopColor={look.end}/></LinearGradient></Defs>
    <Rect width="100%" height="100%" fill={`url(#${id})`}/>
    {rings ? <><Circle cx="92%" cy="50%" r={96} fill={look.fg} opacity={0.06}/><Circle cx="90%" cy="50%" r={64} fill={look.fg} opacity={0.05}/></> : null}
  </Svg>;
}

/** The advertiser's logo on a white tile (so any logo reads on any brand colour), or its initial when it has none. */
export function BrandMark({ offer, size = 40, look }: { offer: PartnerOffer; size?: number; look: OfferLook }) {
  const [failed, setFailed] = useState(false);
  return <View accessible={false} style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: "rgb(255,255,255)", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
    {offer.logo && !failed
      ? <Image source={{ uri: offer.logo }} onError={() => setFailed(true)} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: size * 0.78, height: size * 0.78 }}/>
      : <Text variant="heading" style={{ color: look.branded ? look.cta : "rgb(31,41,55)", fontSize: size * 0.46, lineHeight: size * 0.6, fontWeight: "700" }}>{initialOf(offer.brand)}</Text>}
  </View>;
}

/** The sponsorship disclosure that always sits on top of a brand's own banner. */
export function SponsoredChip({ offer, compact = false }: { offer: PartnerOffer; compact?: boolean }) {
  return <View pointerEvents="none" style={{ alignSelf: "flex-start", backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 999, paddingHorizontal: compact ? 7 : 9, paddingVertical: compact ? 2 : 3 }}>
    <Text variant="caption" numberOfLines={1} style={{ color: "rgb(255,255,255)", fontSize: compact ? 10 : 11, lineHeight: compact ? 14 : 16 }}>{sponsorLabel(offer)} · {offer.brand}</Text>
  </View>;
}

/** A brand banner. If the image cannot load, the generated brand look is drawn instead, so a card is never blank. */
export function BrandImage({ uri, label, fallback }: { uri: string; label: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return <Image source={{ uri }} onError={() => setFailed(true)} resizeMode="cover" accessibilityLabel={label} accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill}/>;
}

/** 16:9 header for the pop-up and the full page: the brand's offer image, or its colours with the logo. */
export function OfferHero({ offer, aspectRatio = 16 / 9 }: { offer: PartnerOffer; aspectRatio?: number }) {
  const look = useOfferLook(offer);
  const m = useMessages().growth.partners;
  const generated = <>
    <BrandBackdrop look={look}/>
    {look.branded ? null : <View pointerEvents="none" style={{ position: "absolute", right: 14, bottom: 6 }}><PartnerArtwork category={offer.category} size={110}/></View>}
    {look.branded ? <View style={{ position: "absolute", left: 20, bottom: 18 }}><BrandMark offer={offer} size={64} look={look}/></View> : null}
  </>;
  return <View style={{ aspectRatio, overflow: "hidden", backgroundColor: look.end }}>
    {offer.assets?.hero ? <BrandImage uri={offer.assets.hero} label={m.offerImage(offer.brand)} fallback={generated}/> : generated}
    <View style={{ position: "absolute", left: 14, top: 14 }}><SponsoredChip offer={offer}/></View>
  </View>;
}

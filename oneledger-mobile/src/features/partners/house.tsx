import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useId } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop, G } from "react-native-svg";
import { Text } from "@/components/ds";
import { withAlpha } from "@/theme/alpha";
import { useTheme } from "@/theme/ThemeProvider";
import { getMessages, useMessages } from "@/i18n/messages";
import { formatDayMonth } from "@/lib/kigali-time";
import { nextMilestone, type ReferralSummary } from "../../../../web/shared/referrals";
import type { PartnerOffer } from "./model";

/**
 * OneLedger's own promotions ("house" promotions). They rotate in the same placements as partner offers but
 * are not advertising: they point to a screen inside the app, are labelled "From OneLedger", are never
 * counted, and do not depend on the partner delivery switch.
 */
export type HousePromo = {
  /** Always starts with "house-", so it can never be mistaken for a partner offer id. */
  id: string;
  kicker: string;
  title: string;
  body: string;
  cta: string;
  /** The in-app screen it opens. */
  route: "/referrals";
};
export const HOUSE_PREFIX = "house-";
export const isHouseId = (id: string) => id.startsWith(HOUSE_PREFIX);
/** "From OneLedger", in the app's language. */
export const houseLabel = () => getMessages().growth.referrals.house.label;

/** Black + lime, the OneLedger brand: the same in light and dark mode. The lime is the theme's brand token. */
const INK = { ink: "rgb(17,17,17)", inkAlt: "rgb(31,42,18)", onInk: "rgb(255,255,255)", onInkMuted: "rgba(255,255,255,0.74)", onLime: "rgb(17,17,17)" } as const;
function useHouseLook() {
  const { colors, isDark } = useTheme();
  // In dark mode the black card would melt into the page, so it gets a faint lime outline.
  const edge = isDark ? { borderWidth: 1, borderColor: withAlpha(colors.brandLime, 0.3) } : null;
  return { ...INK, lime: colors.brandLime, edge };
}

/**
 * The Invite friends promotion. It is always there, so More never loses its banner: a running offer
 * with a reward fills it with that reward, and with none it just asks people to share OneLedger.
 * Rewards are only ever named from the server's terms.
 */
export function invitePromo(summary: ReferralSummary | null | undefined): HousePromo {
  const offer = summary?.available ? summary.offer : null;
  const m = getMessages().growth.referrals;
  const id = `${HOUSE_PREFIX}invite`;
  if (offer && (offer.referrerDays || offer.friendDays)) return { id, kicker: m.house.kicker, title: m.offerTitle(offer), body: m.house.body(offer), cta: m.house.cta, route: "/referrals" };
  if (offer?.credits) return { id, kicker: m.house.kicker, title: m.offerTitle(offer), body: m.house.shareBody, cta: m.house.cta, route: "/referrals" };
  return { id, kicker: m.house.shareKicker, title: m.shareOneLedger, body: m.house.shareBody, cta: m.house.shareCta, route: "/referrals" };
}

/** A house promotion carried through the placement carousel as an offer-shaped slide. */
export type HouseSlide = PartnerOffer & { house: HousePromo };
export function houseSlide(promo: HousePromo): HouseSlide {
  return {
    id: promo.id, brandId: "oneledger", brand: "OneLedger", category: "Learning", title: promo.title, benefit: promo.body,
    eligibility: "", terms: "", destination: "", endsOn: "9999-12-31", country: "Rwanda", language: "English", homeFeatured: false, house: promo,
  };
}
export const asHouse = (offer: PartnerOffer): HousePromo | null => ("house" in offer ? (offer as HouseSlide).house : null);

/** Gift box with confetti: drawn, so it is sharp at any size and needs no image download. */
function GiftArt({ size = 112 }: { size?: number }) {
  const { lime, onInk, ink } = useHouseLook();
  return <Svg width={size} height={size} viewBox="0 0 120 120" accessible={false} pointerEvents="none">
    <G opacity={0.9}>
      <Circle cx="14" cy="22" r="4" fill={lime}/><Circle cx="104" cy="14" r="3" fill={onInk} opacity={0.6}/>
      <Rect x="96" y="44" width="10" height="4" rx="2" fill={lime} transform="rotate(35 101 46)"/>
      <Rect x="8" y="64" width="10" height="4" rx="2" fill={onInk} opacity={0.5} transform="rotate(-30 13 66)"/>
      <Circle cx="108" cy="92" r="4" fill={onInk} opacity={0.35}/>
    </G>
    <Rect x="26" y="56" width="68" height="50" rx="8" fill={lime}/>
    <Rect x="20" y="42" width="80" height="20" rx="6" fill={lime}/>
    <Rect x="20" y="42" width="80" height="20" rx="6" fill={ink} opacity={0.12}/>
    <Rect x="54" y="42" width="12" height="64" fill={ink}/>
    <Circle cx="50" cy="36" r="11" fill="none" stroke={lime} strokeWidth={6}/>
    <Circle cx="70" cy="36" r="11" fill="none" stroke={lime} strokeWidth={6}/>
  </Svg>;
}

function Backdrop() {
  const look = useHouseLook();
  const id = `house-${useId().replace(/:/g, "")}`;
  // Wrapped in an absolute View: an Svg sized "100%" inside a padded card only covers the padding box,
  // which left a hard edge on the right and bottom.
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Svg width="100%" height="100%" accessible={false}>
      <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop stopColor={look.ink}/><Stop offset="0.65" stopColor={look.ink}/><Stop offset="1" stopColor={look.inkAlt}/></LinearGradient></Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`}/>
      <Circle cx="88%" cy="20%" r={70} fill={look.lime} opacity={0.08}/>
    </Svg>
  </View>;
}

const open = (promo: HousePromo) => router.push(promo.route);

/** The wide banner, the same proportions as a partner's wide banner. */
export function HouseBanner({ promo }: { promo: HousePromo }) {
  const look = useHouseLook();
  return <Pressable testID={`house-banner-${promo.id}`} accessibilityRole="button" accessibilityLabel={`${promo.title}. ${promo.cta}`} accessibilityHint={houseLabel()}
    onPress={() => open(promo)} style={({ pressed }) => [styles.wide, look.edge, { opacity: pressed ? 0.92 : 1 }]}>
    <Backdrop/>
    <View pointerEvents="none" style={styles.wideArt}><GiftArt size={104}/></View>
    <View style={styles.wideCopy}>
      <Text variant="caption" numberOfLines={1} style={[styles.kicker, { color: look.lime }]}>{houseLabel()} · {promo.kicker}</Text>
      <Text variant="heading" numberOfLines={3} style={styles.wideTitle}>{promo.title}</Text>
      <View style={[styles.pill, { backgroundColor: look.lime }]}><Text variant="label" style={styles.pillText}>{promo.cta}</Text><Feather name="arrow-right" size={14} color={look.onLime}/></View>
    </View>
  </Pressable>;
}

/** The slim strip, for placements set to the bar format. */
export function HouseBar({ promo }: { promo: HousePromo }) {
  const look = useHouseLook();
  return <Pressable testID={`house-bar-${promo.id}`} accessibilityRole="button" accessibilityLabel={`${promo.title}. ${promo.cta}`} accessibilityHint={houseLabel()}
    onPress={() => open(promo)} style={({ pressed }) => [styles.bar, look.edge, { opacity: pressed ? 0.92 : 1 }]}>
    <Backdrop/>
    <View style={[styles.barIcon, { backgroundColor: look.lime }]}><Feather name="gift" size={18} color={look.onLime}/></View>
    <View style={{ flex: 1, gap: 1 }}>
      <Text variant="caption" numberOfLines={1} style={[styles.kicker, { color: look.lime }]}>{houseLabel()}</Text>
      <Text variant="label" numberOfLines={1} style={{ color: look.onInk, fontWeight: "600" }}>{promo.title}</Text>
    </View>
    <Feather name="arrow-right" size={18} color={look.lime}/>
  </Pressable>;
}

/**
 * The big banner at the top of Invite friends: what everyone gets, at a glance.
 * Shown only while an offer with a reward is running.
 */
export function GiveawayBanner({ summary }: { summary: ReferralSummary | null | undefined }) {
  const look = useHouseLook();
  const m = useMessages().growth.referrals, h = m.house;
  const offer = summary?.available ? summary.offer : null;
  if (!offer || !(offer.referrerDays || offer.friendDays)) return null;
  // The next bonus this person can still reach, as Rules and the progress card describe it.
  const bonus = nextMilestone(offer, summary?.counted ?? 0);
  const endsText = offer.endsAt && !Number.isNaN(Date.parse(offer.endsAt)) ? formatDayMonth(offer.endsAt) : null;
  return <View testID="giveaway-banner" accessible accessibilityRole="summary"
    accessibilityLabel={h.a11y(offer, bonus, endsText)}
    style={[styles.giveaway, look.edge]}>
    <Backdrop/>
    <View pointerEvents="none" style={styles.giveawayArt}><GiftArt size={132}/></View>
    <View style={[styles.badge, { backgroundColor: look.lime }]}><Feather name="zap" size={12} color={look.onLime}/><Text variant="caption" style={styles.badgeText}>{h.giveaway}{endsText ? h.ends(endsText) : ""}</Text></View>
    <Text variant="title" style={styles.giveawayTitle}>{m.offerTitle(offer)}</Text>
    <View style={styles.tiles}>
      {offer.referrerDays ? <Tile value={m.daysOf(offer.referrerDays)} label={offer.maxRewards === 1 ? h.forYouFirst : h.forYouEach}/> : null}
      {offer.friendDays ? <Tile value={m.daysOf(offer.friendDays)} label={h.forFriend}/> : null}
      {offer.creditsPerFriend ? <Tile value={h.credits(offer.creditsPerFriend)} label={offer.referrerDays ? h.creditsAfter : h.creditsEach}/> : null}
      {bonus ? <Tile value={`+${m.daysOf(bonus.days)}`} label={h.bonus(bonus.friends)}/> : null}
    </View>
  </View>;
}
function Tile({ value, label }: { value: string; label: string }) {
  const look = useHouseLook();
  return <View style={[styles.tile, { borderColor: withAlpha(look.lime, 0.35) }]}>
    <Text variant="heading" style={{ color: look.lime, fontSize: 18, lineHeight: 23 }}>{value}</Text>
    <Text variant="caption" style={{ color: look.onInkMuted }}>{label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  wide: { aspectRatio: 2.14, borderRadius: 22, borderCurve: "continuous", overflow: "hidden", padding: 16, flexDirection: "row", backgroundColor: INK.ink },
  wideArt: { position: "absolute", right: 4, bottom: 4 },
  wideCopy: { flex: 1, maxWidth: "64%", justifyContent: "space-between", gap: 6 },
  wideTitle: { color: INK.onInk, fontSize: 18, lineHeight: 23 },
  kicker: { fontSize: 11, lineHeight: 16, fontWeight: "600" },
  pill: { alignSelf: "flex-start", borderRadius: 999, height: 32, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 },
  pillText: { color: INK.onLime, fontWeight: "700", fontSize: 13 },
  bar: { borderRadius: 18, borderCurve: "continuous", overflow: "hidden", minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: INK.ink },
  barIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  giveaway: { borderRadius: 26, borderCurve: "continuous", overflow: "hidden", padding: 20, gap: 12, backgroundColor: INK.ink, minHeight: 200 },
  giveawayArt: { position: "absolute", right: -6, top: 6 },
  badge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { color: INK.onLime, fontWeight: "700", fontSize: 11, lineHeight: 15 },
  giveawayTitle: { color: INK.onInk, maxWidth: "70%" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  tile: { flexGrow: 1, flexBasis: 90, borderRadius: 14, padding: 10, backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1 },
});

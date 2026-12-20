import Feather from "@expo/vector-icons/Feather";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import { Text } from "@/components/ds";
import { isBrandMotionEnabled, useFoldEnabled } from "@/components/brand/flags";
import { useMotionReduced } from "@/motion/preferences";
import { lookup, useMessages } from "@/i18n";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { PLANS, type PlanId } from "./catalog";
import { familyOf } from "./family";
import { PLAN_ROOM } from "./rooms";

// The scenes are 4:3. Each fills a square box; `focus` says which part of the
// extra width to keep (0 = left edge, 0.5 = centre).
export const ART = [
  { source: require("../../../assets/paywall/fold-ledger.jpg"), focus: 0.5 },
  { source: require("../../../assets/paywall/fold-garden.jpg"), focus: 0.5 },
  { source: require("../../../assets/paywall/fold-workspace.jpg"), focus: 0.55 },
];
const ACTIVITIES = ["A little clarity, every day.", "More room for your goals.", "Give your business a clear view."];
const ICONS = ["book-open", "target", "briefcase"] as const;
const artIndex = (id: PlanId) => PLANS.findIndex(p => p.id === id);
const GAP = 16;

/** Swipeable mascot boxes, one per plan of the same family, with the neighbour peeking in. */
export function PlanCardCarousel({ selected, onSelect, width, tileSize }: {
  selected: PlanId; onSelect(id: PlanId): void; width: number; tileSize: number;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const enabled = useFoldEnabled();
  const reduced = useMotionReduced();
  const dragging = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const plans = familyOf(selected);
  const shown = PLANS.filter(p => plans.includes(p.id));
  const index = shown.findIndex(p => p.id === selected);
  const stride = tileSize + GAP;
  const { room, ink } = PLAN_ROOM[selected];
  const w = useMessages().paid.carousel;
  const activity = (id: PlanId) => lookup(w, id) ?? ACTIVITIES[artIndex(id)];
  useEffect(() => {
    scroll.current?.scrollTo({ x: index * stride, animated: !reduced && isBrandMotionEnabled() });
  }, [index, stride, reduced]);
  function align() {
    scroll.current?.scrollTo({ x: index * stride, animated: false });
  }
  function settled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!dragging.current) return;
    dragging.current = false;
    const next = Math.max(0, Math.min(shown.length - 1, Math.round(event.nativeEvent.contentOffset.x / stride)));
    if (next !== index) onSelect(shown[next].id);
  }
  return <View>
    <ScrollView testID="paywall-plan-carousel" ref={scroll} horizontal showsHorizontalScrollIndicator={false}
      style={{ height: tileSize, flexGrow: 0, flexShrink: 0 }} nestedScrollEnabled directionalLockEnabled
      snapToInterval={stride} decelerationRate="fast" contentOffset={{ x: index * stride, y: 0 }}
      onContentSizeChange={align} onLayout={align}
      onScrollBeginDrag={() => { dragging.current = true; }} onMomentumScrollEnd={settled}
      onScrollEndDrag={event => { if (Math.abs(event.nativeEvent.velocity?.x ?? 1) < 0.01) settled(event); }}
      contentContainerStyle={[styles.deck, { paddingHorizontal: Math.max(0, (width - tileSize) / 2) }]}>
      {shown.map((plan, i) => { const art = artIndex(plan.id); return <View key={plan.id} testID={`paywall-card-${plan.id}`}
        style={[styles.tile, { width: tileSize, height: tileSize, borderRadius: tileSize * 0.16 }, i !== index && styles.aside]}
        accessibilityElementsHidden={i !== index} importantForAccessibility={i !== index ? "no-hide-descendants" : "auto"}>
        {enabled && !failed[art] ? <Pressable accessible={false} onPress={() => onSelect(plan.id)}>
          <Image testID={`paywall-art-${plan.id}`} source={ART[art].source} resizeMode="cover"
            // Both dimensions must be set, or a bundled image keeps its own 1448×1086.
            style={{ width: tileSize * 4 / 3, height: tileSize, marginLeft: -(tileSize / 3) * ART[art].focus }}
            accessible={false} onError={() => setFailed(old => ({ ...old, [art]: true }))} accessibilityIgnoresInvertColors />
        </Pressable>
          : <View style={styles.fallback}><Feather name={ICONS[art]} size={30} color={colors.insightInk}/>
            <Text variant="caption" color="insightInk" style={styles.center}>{activity(plan.id)}</Text>
            {enabled ? <Pressable accessibilityRole="button" accessibilityLabel={w.retry(plan.name)} style={styles.retry} onPress={() => setFailed(old => ({ ...old, [art]: false }))}><Feather name="refresh-cw" size={16} color={colors.textPrimary}/><Text variant="caption">{w.reload}</Text></Pressable> : null}
          </View>}
      </View>; })}
    </ScrollView>
    <View style={styles.name} accessible accessibilityRole="header" accessibilityLabel={`OneLedger ${shown[index].name}`}>
      <Text style={styles.wordmark}>OneLedger</Text>
      <View style={[styles.tag, { backgroundColor: colors[ink] }]}><Text variant="label" color={room}>{shown[index].name}</Text></View>
    </View>
    {shown.length > 1 ? <View style={styles.dots}>{shown.map((plan, i) => <Pressable key={plan.id} accessibilityRole="button" accessibilityLabel={w.show(plan.name)} accessibilityState={{ selected: index === i }} onPress={() => onSelect(plan.id)} style={styles.dotTarget}>
      <View style={[styles.dot, index === i ? styles.dotOn : null]} />
    </Pressable>)}</View> : null}
  </View>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  deck: { gap: GAP, alignItems: "center" },
  tile: { overflow: "hidden", backgroundColor: c.insightBg, borderCurve: "continuous" },
  aside: { transform: [{ scale: 0.94 }] },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 12 }, center: { textAlign: "center" },
  retry: { minHeight: 44, paddingHorizontal: 12, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.surface },
  name: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 8, paddingHorizontal: 20 },
  wordmark: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.8 },
  tag: { borderRadius: 9, paddingHorizontal: 10, paddingVertical: 3 },
  dots: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginVertical: -6 },
  dotTarget: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  dot: { height: 7, width: 7, borderRadius: 4, backgroundColor: c.textPrimary, opacity: 0.22 },
  dotOn: { width: 22, opacity: 1 },
}));

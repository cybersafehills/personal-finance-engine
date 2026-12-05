import Feather from "@expo/vector-icons/Feather";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";

import { Badge, Text } from "@/components/ds";
import { isBrandMotionEnabled, useFoldEnabled } from "@/components/brand/flags";
import { useReduceMotion } from "@/components/brand/useReduceMotion";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { PAYWALL_BENEFITS, PLANS, priceRwf, type Interval, type PlanId } from "./catalog";

const ART = [
  require("../../../assets/paywall/fold-ledger.png"),
  require("../../../assets/paywall/fold-garden.png"),
  require("../../../assets/paywall/fold-workspace.png"),
];
const ACTIVITIES = ["A little clarity, every day.", "More room for your goals.", "Give your business a clear view."];

export function PlanCardCarousel({ selected, interval, onSelect, width, artworkHeight }: {
  selected: PlanId; interval: Interval; onSelect(id: PlanId): void; width: number; artworkHeight?: number;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const enabled = useFoldEnabled();
  const reduced = useReduceMotion();
  const dragging = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const index = PLANS.findIndex(p => p.id === selected);
  const cardWidth = Math.max(200, width - 56);
  const stride = cardWidth + 12;
  // Static RN images inherit their asset dimensions unless explicitly overridden.
  // Both dimensions must be set: absoluteFill alone kept the original 1448×1086.
  const artworkSize = { width: cardWidth, height: artworkHeight ?? cardWidth * 3 / 4 };
  const [measured, setMeasured] = useState<{ width: number; artworkHeight?: number; heights: Record<string, number> }>({ width: 0, heights: {} });
  const heights = measured.width === cardWidth ? Object.values(measured.heights) : [];
  const deckHeight = heights.length ? Math.max(...heights) : artworkSize.height + 260;
  function measureCard(id: string, height: number) {
    if (height <= 0) return;
    setMeasured(old => {
      if (old.width === cardWidth && Math.abs((old.heights[id] ?? 0) - height) < 0.5) return old;
      return { width: cardWidth, heights: { ...(old.width === cardWidth ? old.heights : {}), [id]: height } };
    });
  }
  useEffect(() => {
    scroll.current?.scrollTo({ x: index * stride, animated: !reduced && isBrandMotionEnabled() });
  }, [index, stride, reduced]);
  function align() {
    scroll.current?.scrollTo({ x: index * stride, animated: false });
  }
  function settled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!dragging.current) return;
    dragging.current = false;
    const next = Math.max(0, Math.min(PLANS.length - 1, Math.round(event.nativeEvent.contentOffset.x / stride)));
    if (next !== index) onSelect(PLANS[next].id);
  }
  function step(delta: number) { onSelect(PLANS[(index + delta + PLANS.length) % PLANS.length].id); }
  return <View>
    <ScrollView testID="paywall-plan-carousel" ref={scroll} horizontal showsHorizontalScrollIndicator={false}
      style={{ height: deckHeight, flexGrow: 0, flexShrink: 0 }} nestedScrollEnabled directionalLockEnabled
      snapToInterval={stride} decelerationRate="fast" contentOffset={{ x: index * stride, y: 0 }}
      onContentSizeChange={align} onLayout={align}
      onScrollBeginDrag={() => { dragging.current = true; }} onMomentumScrollEnd={settled}
      onScrollEndDrag={event => { if (Math.abs(event.nativeEvent.velocity?.x ?? 1) < 0.01) settled(event); }}
      contentContainerStyle={[styles.deck, { paddingHorizontal: (width - cardWidth) / 2 }]}>
      {PLANS.map((plan, i) => <View key={plan.id} testID={`paywall-card-${plan.id}`} style={[styles.card, { width: cardWidth }]} onLayout={event => measureCard(plan.id, event.nativeEvent.layout.height)}
        accessibilityElementsHidden={i !== index} importantForAccessibility={i !== index ? "no-hide-descendants" : "auto"}>
        <View style={[artworkSize, styles.art]}>
          {enabled && !failed[i] ? <Image testID={`paywall-art-${plan.id}`} source={ART[i]} resizeMode="contain" style={artworkSize}
            accessible={false} onError={() => setFailed(old => ({ ...old, [i]: true }))} accessibilityIgnoresInvertColors />
            : <View style={styles.fallback}><Feather name={i === 0 ? "book-open" : i === 1 ? "target" : "briefcase"} size={36} color={colors.insightInk}/>
              <Text variant="bodyStrong" color="insightInk" style={styles.fallbackText}>{ACTIVITIES[i]}</Text>
              {enabled ? <Pressable accessibilityRole="button" accessibilityLabel={`Retry ${plan.name} illustration`} style={styles.retry} onPress={() => setFailed(old => ({ ...old, [i]: false }))}><Feather name="refresh-cw" size={16} color={colors.textPrimary}/><Text variant="caption">Reload image</Text></Pressable> : null}
            </View>}
        </View>
        <View style={styles.details}>
          <View style={styles.titleRow}><Text variant="heading" accessibilityRole="header" style={styles.title}>OneLedger {plan.name}</Text><Text variant="caption" color="textMuted">0{i + 1} / 03</Text></View>
          <View style={styles.priceRow}><Text tabular style={styles.price}>{priceRwf(plan.id, interval).toLocaleString("en-US")}</Text><Text variant="caption" color="textSecondary">RWF / {interval === "monthly" ? "month" : "year"}</Text></View>
          <View style={styles.benefits}>{PAYWALL_BENEFITS[plan.id].map(benefit => <View key={benefit.label} style={styles.benefit}>
            <Feather name="check" size={15} color={colors.moneyPositive}/><Text style={styles.benefitLabel}>{benefit.label}</Text>
            {benefit.status === "rollout" ? <Badge variant="attention">Limited rollout</Badge> : null}
          </View>)}</View>
        </View>
      </View>)}
    </ScrollView>
    <View style={styles.navigation}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous plan" onPress={() => step(-1)} style={styles.arrow}><Feather name="chevron-left" size={22} color={colors.onSolid}/></Pressable>
      <View style={styles.dots}>{PLANS.map((plan, i) => <Pressable key={plan.id} accessibilityRole="button" accessibilityLabel={`Show ${plan.name}`} accessibilityState={{ selected: index === i }} onPress={() => onSelect(plan.id)} style={styles.dotTarget}>
        <View style={[styles.dot, { width: index === i ? 22 : 6, opacity: index === i ? 1 : 0.55 }]} />
      </Pressable>)}</View>
      <Pressable accessibilityRole="button" accessibilityLabel="Next plan" onPress={() => step(1)} style={styles.arrow}><Feather name="chevron-right" size={22} color={colors.onSolid}/></Pressable>
    </View>

  </View>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  deck: { gap: 12, alignItems: "flex-start" }, card: { borderRadius: 28, overflow: "hidden", backgroundColor: c.background },
  art: { backgroundColor: c.background }, fallback: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  fallbackText: { textAlign: "center" }, retry: { minHeight: 44, paddingHorizontal: 12, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.surface },
  details: { padding: 14, gap: 6 }, titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { flex: 1, fontSize: 22, lineHeight: 28, letterSpacing: -0.7 },
  priceRow: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 5, marginBottom: 4 },
  price: { fontFamily: fonts.semibold, fontSize: 30, lineHeight: 36, letterSpacing: -0.8 },
  benefits: { gap: 6 }, benefit: { flexDirection: "row", alignItems: "center", gap: 8 }, benefitLabel: { flex: 1, fontSize: 13, lineHeight: 19 },
  navigation: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 4 },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dots: { flexDirection: "row", alignItems: "center", justifyContent: "center", height: 44 },
  dotTarget: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }, dot: { height: 6, borderRadius: 3, backgroundColor: c.onSolid },
}));

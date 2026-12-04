import Feather from "@expo/vector-icons/Feather";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Text } from "@/components/ds";
import { useFoldEnabled, isBrandMotionEnabled } from "@/components/brand/flags";
import { useReduceMotion } from "@/components/brand/useReduceMotion";
import { useTheme } from "@/theme/ThemeProvider";
import { PLANS, type PlanId } from "./catalog";

const ART = [
  require("../../../assets/paywall/fold-ledger.png"),
  require("../../../assets/paywall/fold-garden.png"),
  require("../../../assets/paywall/fold-workspace.png"),
];
const ACTIVITIES = ["A little clarity, every day.", "More room for your goals.", "Give your business a clear view."];

export function PlanArtCarousel({ selected, onSelect, width }: { selected: PlanId; onSelect(id: PlanId): void; width: number }) {
  const { colors } = useTheme();
  const enabled = useFoldEnabled();
  const reduced = useReduceMotion();
  const dragging = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const index = PLANS.findIndex(p => p.id === selected);
  const cardWidth = Math.max(220, width - 64);
  const stride = cardWidth + 12;
  const height = Math.min(232, cardWidth * 0.72);
  useEffect(() => {
    scroll.current?.scrollTo({ x: index * stride, animated: !reduced && isBrandMotionEnabled() });
  }, [index, stride, reduced]);
  function settled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!dragging.current) return;
    dragging.current = false;
    const next = Math.max(0, Math.min(PLANS.length - 1, Math.round(event.nativeEvent.contentOffset.x / stride)));
    if (next !== index) onSelect(PLANS[next].id);
  }
  return <View style={styles.section}>
    <ScrollView testID="paywall-art-carousel" ref={scroll} horizontal showsHorizontalScrollIndicator={false} snapToInterval={stride} decelerationRate="fast"
      onScrollBeginDrag={() => { dragging.current = true; }} onMomentumScrollEnd={settled} contentContainerStyle={[styles.deck, { paddingHorizontal: (width - cardWidth) / 2 }]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {PLANS.map((plan, i) => <View key={plan.id} style={[styles.art, { width: cardWidth, height, backgroundColor: colors.insightBg }]}>
        {enabled && !failed[i] ? <Image testID={`paywall-art-${plan.id}`} source={ART[i]} resizeMode="cover" style={StyleSheet.absoluteFill} onError={() => setFailed(old => ({ ...old, [i]: true }))} accessibilityIgnoresInvertColors />
          : <View style={styles.fallback}><Feather name={i === 0 ? "book-open" : i === 1 ? "target" : "briefcase"} size={48} color={colors.insightInk}/><Text variant="bodyStrong" color="insightInk">{ACTIVITIES[i]}</Text></View>}
      </View>)}
    </ScrollView>
    <View style={styles.dots}>{PLANS.map((plan, i) => <Pressable key={plan.id} accessibilityRole="button" accessibilityLabel={`Show ${plan.name}`} accessibilityState={{ selected: index === i }} onPress={() => onSelect(plan.id)} style={styles.dotTarget}>
      <View style={[styles.dot, { width: index === i ? 22 : 6, backgroundColor: index === i ? colors.textPrimary : colors.borderStrong }]} />
    </Pressable>)}</View>
  </View>;
}
const styles = StyleSheet.create({
  section: { gap: 0 }, deck: { gap: 12 }, art: { borderRadius: 30, overflow: "hidden" },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 },
  dots: { flexDirection: "row", alignItems: "center", justifyContent: "center", height: 44 },
  dotTarget: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  dot: { height: 6, borderRadius: 3 },
});

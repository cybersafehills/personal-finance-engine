// Step 15: the plans, at list price. There is no checkout and no trial yet, and the screen says so.
import Feather from "@expo/vector-icons/Feather";
import * as Linking from "expo-linking";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { formatRwf, INTERVALS, offeredIntervals, PAYWALL_BENEFITS, PLANS, priceRwf, type Interval, type PlanId } from "@/features/plan/catalog";
import { config } from "@/lib/config";
import { journey as c } from "@/theme/journey-art";

import { Chips, Problem } from "./Fields";

type Props = { plan: PlanId; interval: Interval; reason: string; onPlan(plan: PlanId): void; onInterval(interval: Interval): void };

export function JourneyPlans({ plan, interval, reason, onPlan, onInterval }: Props) {
  const [problem, setProblem] = useState<string | null>(null);
  async function open(url: string) {
    setProblem(null);
    try { await Linking.openURL(url); } catch { setProblem("Couldn't open that page. Please try again."); }
  }
  return (
    <View>
      <Chips label="Billing" options={offeredIntervals(plan).map((i) => ({ value: i, label: INTERVALS[i].label }))} value={interval} onChange={(v) => onInterval(v as Interval)} />
      <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel="Plan">
        {PLANS.map((p) => {
          const on = p.id === plan;
          const shown = priceRwf(p.id, interval) === null ? "monthly" : interval;
          const price = `${formatRwf(priceRwf(p.id, shown)!)} per ${INTERVALS[shown].unit}`;
          return (
            <PressableScale key={p.id} accessibilityRole="radio" accessibilityLabel={`${p.name}, ${price}`} accessibilityState={{ checked: on }} onPress={() => onPlan(p.id)} style={[styles.card, on && styles.on]}>
              <View style={styles.head}>
                <Text variant="bodyStrong" style={styles.ink}>{p.name}</Text>
                <Text variant="label" tabular style={styles.ink}>{price}</Text>
              </View>
              {on ? PAYWALL_BENEFITS[p.id].map((b) => (
                <View key={b.label} style={styles.benefit}>
                  <Feather name="check" size={14} color={c.amber} />
                  <Text variant="caption" style={[styles.ink, styles.fill]}>{b.label}</Text>
                </View>
              )) : null}
            </PressableScale>
          );
        })}
      </View>
      <View style={styles.foot}>
        <Text variant="caption" style={styles.ink}>{reason}</Text>
        <Text variant="caption" style={styles.ink}>Checkout coming soon. No payment today.</Text>
        <View style={styles.links}>
          <Pressable accessibilityRole="link" onPress={() => void open("https://www.oneledger.me/pricing#pricing-questions")} style={styles.link}><Text variant="caption" style={styles.linkText}>Billing details</Text></Pressable>
          <Pressable accessibilityRole="link" onPress={() => void open(`${config.apiBaseUrl}/legal/privacy`)} style={styles.link}><Text variant="caption" style={styles.linkText}>Privacy notice</Text></Pressable>
        </View>
      </View>
      <Problem>{problem}</Problem>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { marginTop: 12, gap: 8 },
  card: { borderRadius: 16, borderWidth: 2, borderColor: c.sand, backgroundColor: c.paper, paddingHorizontal: 14, paddingVertical: 12, gap: 5 },
  on: { borderColor: c.amber },
  head: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 10 },
  benefit: { flexDirection: "row", alignItems: "center", gap: 8 },
  ink: { color: c.paperInk },
  foot: { marginTop: 10, borderRadius: 14, backgroundColor: c.paper, paddingHorizontal: 14, paddingTop: 10, gap: 4 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 18 },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { color: c.paperInk, textDecorationLine: "underline" },
});

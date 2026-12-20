import { useMessages } from "@/i18n/messages";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { Text } from "@/components/ds";
import type { BudgetsResult } from "@/features/budgets/parse";
import { totals, worstStatus } from "@/features/budgets/display";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { kigaliDateKey } from "@/lib/kigali-time";
import type { SupportedCurrency } from "@/lib/money";
import { useTheme } from "@/theme/ThemeProvider";

import { daysLeftLabel, daysRemaining, homeStatus } from "./display";
import { compactMoney } from "./live-data";

const R = 22;
const LENGTH = 2 * Math.PI * R;

/**
 * The budget as a small ring on the balance card: how much is used, coloured by
 * how it is going, and a tap away from Plan. The number is written inside and the
 * status is spoken, so colour is never the only signal.
 */
export function BudgetRing({ result, currency, now, error }: { result: BudgetsResult | null; currency: SupportedCurrency; now: Date; error: string | null }) {
  const { amountsHidden } = usePrivacy();
  const { colors } = useTheme();
  const t = useMessages().activity.home;
  const day = kigaliDateKey(now.toISOString());
  const budgets = result?.ok ? result.budgets.filter((b) => b.currency === currency && b.periodStart <= day && b.periodEnd >= day).sort((a, b) => b.periodStart.localeCompare(a.periodStart) || a.id.localeCompare(b.id)) : [];
  const budget = budgets[0];
  const sum = budget ? totals(budget.allocations) : null;
  const worst = budget ? worstStatus(budget.allocations) : null;
  const status = worst ? homeStatus(worst) : null;
  const percent = sum && sum.percentUsed !== null && !amountsHidden ? Math.round(sum.percentUsed) : null;
  const over = worst === "exceeded" || (percent !== null && percent > 100);
  const arc = over ? colors.budgetRingOver : worst === "watch" || worst === "at_risk" ? colors.budgetRingWatch : colors.budgetRingOk;
  const fraction = percent === null ? 0 : Math.max(0, Math.min(1, percent / 100));
  const money = (n: number) => (Number.isSafeInteger(n) ? compactMoney(BigInt(n), currency) : t.unavailableLower);
  const projected = budget?.allocations.length && budget.allocations.every((a) => a.projectedMinor !== null) ? budget.allocations.reduce((s, a) => s + a.projectedMinor!, 0) : null;
  const label = budget && sum && status
    ? [
        t.budgetNamed(budget.name),
        percent === null ? null : t.percentUsed(percent),
        status.label,
        daysLeftLabel(daysRemaining(budget.periodEnd, now.toISOString())),
        amountsHidden ? t.amountsHidden : t.remainingAmount(money(sum.remainingMinor)),
        amountsHidden || projected === null ? null : t.projectedAmount(money(projected)),
        budget.uncategorizedCount + budget.unmappedCount > 0 ? t.needsBudgetCategory : null,
        t.viewPlan,
      ].filter(Boolean).join(". ")
    : t.ringLabel(error ? t.budgetUnavailable : result && !result.ok ? result.message : result ? t.noActiveBudget(currency) : t.loadingBudget);
  return (
    <Pressable testID="budget-ring" accessibilityRole="button" accessibilityLabel={label} onPress={() => router.navigate("/plan")} style={styles.button}>
      <Svg width={52} height={52} viewBox="0 0 52 52" style={StyleSheet.absoluteFill} accessible={false}>
        <Circle cx={26} cy={26} r={R} fill="none" stroke={colors.onSolid} strokeOpacity={0.25} strokeWidth={5} />
        {fraction > 0 ? <Circle testID="budget-ring-arc" cx={26} cy={26} r={R} fill="none" stroke={arc} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${fraction * LENGTH} ${LENGTH}`} transform="rotate(-90 26 26)" /> : null}
      </Svg>
      <View pointerEvents="none">
        {budget && percent !== null
          ? <Text color="onSolid" style={styles.percent} maxFontSizeMultiplier={1}>{percent > 999 ? "999+" : `${percent}%`}</Text>
          : <Feather name="target" size={18} color={colors.onSolid} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  percent: { fontSize: 12, lineHeight: 15 },
});

import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { useMessages } from "@/i18n";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { COUNT_LABELS, PRICING_POLICY, publicPlanForStored, shownCosts } from "../../../../web/shared/pricing-policy";
import { creditsLeft, planCreditUses, planMonthlyCredits, type SpaceCreditStatus } from "./credit-balance";
import { NOT_OFFERED_USES, planInclusions, WEB_ONLY_LIMITS, WEB_ONLY_USES } from "./inclusions";
import { fullDateTime } from "./words";

// Which limit each inclusion line already gives, by its icon.
const STATED_BY: Record<string, string> = { "credit-card": "wallets", users: "members", link: "sources" };

/** The current plan's credits, what it includes and its limits, each as its own titled block. */
export function CurrentPlanDetails({ stored, credits }: { stored: string; credits: SpaceCreditStatus | null | undefined }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const words = useMessages().paid;
  const w = words.allowances;
  const plan = publicPlanForStored(stored);
  const uses = planCreditUses(plan).filter(kind => !NOT_OFFERED_USES.has(kind));
  const { costs, aiLimit } = shownCosts(credits);
  const left = creditsLeft(credits);
  // One row per thing credits buy, with what one costs.
  const prices = uses.flatMap(kind => kind === "statements"
    ? [{ label: w.kinds.statements, cost: costs.statements }, { label: w.detailedStatements, cost: costs.statements_detailed }]
    : [{ label: WEB_ONLY_USES.has(kind) ? w.onTheWeb(w.kinds[kind]) : w.kinds[kind], cost: costs[kind] }]);
  const included = planInclusions(plan).filter(item => item.icon !== "zap");
  const stated = new Set(included.flatMap(item => STATED_BY[item.icon] ?? []));
  const limits = (Object.keys(COUNT_LABELS) as (keyof typeof COUNT_LABELS)[]).filter(kind => PRICING_POLICY[plan].counts[kind] !== 0 && !stated.has(kind));
  const heading = (title: string) => <Text variant="caption" color="textSecondary" accessibilityRole="header" style={styles.heading}>{title}</Text>;
  return <>
    <View style={styles.section}>
      {heading(w.title)}
      <View style={styles.card}>
        <View style={styles.block}>
          <Text variant="title">{left !== null ? w.creditsLeft(left) : w.monthTotal(planMonthlyCredits(plan))}</Text>
          {credits?.enforced ? <Text variant="caption" color="textSecondary">{w.refreshes(fullDateTime(credits.refresh_at))}</Text> : null}
        </View>
        {prices.length ? <Text variant="caption" color="textSecondary" style={[styles.subheading, styles.divided]}>{w.perUseTitle}</Text> : null}
        {prices.map(row => <View key={row.label} accessible style={[styles.row, styles.divided]}>
          <Text variant="label" style={styles.grow}>{row.label}</Text><Text variant="label" color="textSecondary" tabular>{w.each(row.cost)}</Text>
        </View>)}
      </View>
      {uses.includes("ai") ? <Text variant="caption" color="textSecondary">{w.aiNote(aiLimit)}</Text> : null}
      <Text variant="caption" color="textSecondary">{w.ownCredits}</Text>
    </View>
    <View style={styles.section}>
      {heading(words.includes.title)}
      <View style={styles.card}>
        {included.map((item, i) => <View key={item.text} accessible style={[styles.row, i > 0 && styles.divided]}>
          <Feather name={item.icon as "check"} size={16} color={colors.textSecondary}/><Text variant="label" style={styles.grow}>{item.text}</Text>
        </View>)}
      </View>
    </View>
    <View style={styles.section}>
      {heading(w.limitsTitle)}
      <View style={styles.card}>
        {limits.map((kind, i) => <View key={kind} accessible style={[styles.row, i > 0 && styles.divided]}>
          <Text variant="label" style={styles.grow}>{WEB_ONLY_LIMITS.has(kind) ? w.onTheWeb(w.limits[kind]) : w.limits[kind]}</Text><Text variant="label" color="textSecondary" tabular>{PRICING_POLICY[plan].counts[kind] ?? words.compare.values.Unlimited}</Text>
        </View>)}
      </View>
    </View>
  </>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  section: { gap: 8 },
  heading: { textTransform: "uppercase", letterSpacing: 0.6 },
  card: { borderRadius: 20, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderSubtle, paddingHorizontal: 16 },
  block: { paddingVertical: 14, gap: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 46, paddingVertical: 8 },
  subheading: { paddingTop: 12, paddingBottom: 4 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borderSubtle },
  grow: { flex: 1 },
}));

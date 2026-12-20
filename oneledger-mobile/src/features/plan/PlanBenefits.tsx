import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { PAYWALL_BENEFITS, type PlanId } from "./catalog";
import { PLAN_ROOM } from "./rooms";

/** The selected plan's four highlights, two to a row (one to a row with large text). */
export function PlanBenefits({ plan, stacked }: { plan: PlanId; stacked: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { room, ink } = PLAN_ROOM[plan];
  const words = (useMessages().plans.benefits as Record<string, readonly string[] | undefined>)[plan];
  return <View style={styles.grid}>{PAYWALL_BENEFITS[plan].map((benefit, i) =>
    <View key={benefit.label} accessible style={[styles.benefit, stacked ? styles.full : styles.half]}>
      <View style={[styles.icon, { backgroundColor: colors[room] }]}><Feather name={benefit.icon} size={15} color={colors[ink]}/></View>
      <Text variant="caption" style={styles.text}>{words?.[i] ?? benefit.label}</Text>
    </View>)}</View>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10, paddingHorizontal: 20 },
  benefit: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, minHeight: 60, borderRadius: 18, backgroundColor: c.surface },
  half: { width: "48.5%" }, full: { width: "100%" },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
}));

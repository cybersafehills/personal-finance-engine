import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { useMessages } from "@/i18n";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { type PlanId } from "./catalog";
import { planInclusions } from "./inclusions";
import { PLAN_ROOM } from "./rooms";

/** What the selected plan includes, written on the page itself; it scrolls with the page. */
export function PlanIncludes({ plan }: { plan: PlanId }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { room, ink } = PLAN_ROOM[plan];
  const w = useMessages().paid.includes;
  return <View testID="paywall-includes" style={styles.list} accessibilityLabel={w.title}>
    {planInclusions(plan).map(item => <View key={item.text} accessible style={styles.row}>
      <View style={[styles.icon, { backgroundColor: colors.surface }]}><Feather name={item.icon as "check"} size={14} color={colors[ink]}/></View>
      <Text variant="label" style={styles.text}>{item.text}</Text>
      <View style={[styles.tick, { backgroundColor: colors[ink] }]}><Feather name="check" size={12} color={colors[room]} accessibilityLabel={w.included}/></View>
    </View>)}
  </View>;
}
const useStyles = makeStyles(() => StyleSheet.create({
  list: { paddingHorizontal: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingVertical: 5 },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
  tick: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
}));

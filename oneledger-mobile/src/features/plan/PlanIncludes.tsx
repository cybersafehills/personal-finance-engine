import Feather from "@expo/vector-icons/Feather";
import { ScrollView, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Text } from "@/components/ds";
import { useMessages } from "@/i18n";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { type PlanId } from "./catalog";
import { planInclusions } from "./inclusions";
import { PLAN_ROOM } from "./rooms";

const FADE = 36;

/** What the selected plan includes, in its own fixed-height window that scrolls and fades at the bottom. */
export function PlanIncludes({ plan, height }: { plan: PlanId; height: number }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { room, ink } = PLAN_ROOM[plan];
  const w = useMessages().paid.includes;
  const items = planInclusions(plan);
  return <View style={[styles.window, { height }]} accessibilityLabel={w.title}>
    <ScrollView testID="paywall-includes" nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
      {items.map(item => <View key={item.text} accessible style={styles.row}>
        <View style={[styles.icon, { backgroundColor: colors[room] }]}><Feather name={item.icon as "check"} size={16} color={colors[ink]}/></View>
        <Text variant="body" style={styles.text}>{item.text}</Text>
        <Feather name="check" size={18} color={colors.moneyPositive} accessibilityLabel={w.included}/>
      </View>)}
    </ScrollView>
    <View pointerEvents="none" style={styles.fade}>
      <Svg width="100%" height={FADE}>
        <Defs><LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.surface} stopOpacity={0}/>
          <Stop offset="1" stopColor={colors.surface} stopOpacity={1}/>
        </LinearGradient></Defs>
        <Rect x="0" y="0" width="100%" height={FADE} fill="url(#fade)"/>
      </Svg>
    </View>
  </View>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  window: { marginHorizontal: 20, borderRadius: 24, backgroundColor: c.surface, overflow: "hidden" },
  list: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: FADE },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.borderSubtle },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: FADE },
}));

import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { FoldFigure } from "@/components/brand/FoldFigure";
import { Text } from "@/components/ds";
import { DismissButton } from "@/features/banners/DismissButton";
import { useDismissed } from "@/features/banners/useDismissed";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { withAlpha } from "@/theme/alpha";
import { fonts } from "@/theme/typography";

/** Plan discovery only: the destination shows actual entitlements and sells through the App Store. */
export function PlanPreviewCard() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { hidden, dismiss } = useDismissed("plans-promo");
  if (hidden) return null;
  return <View style={styles.card}>
    <View pointerEvents="none" accessible={false} style={styles.pattern} />
    <DismissButton label="Dismiss plans card" onPress={dismiss} color={colors.onSolid} style={styles.dismiss} />
    <View style={styles.badge}><Feather name="star" size={12} color={colors.onSolid}/><Text variant="caption" color="onSolid" style={styles.badgeText}>ONELEDGER PLANS</Text></View>
    <View style={styles.heading}>
      <Text variant="title" accessibilityRole="header" color="onSolid" style={styles.title}>Find the right plan for your money</Text>
      <FoldFigure pose="guide" height={86}/>
    </View>
    <View style={styles.benefits}>
      {["Free, Personal, Personal Plus & Business", "Wallets, budgets & savings goals", "Monthly or yearly"].map(label => <View key={label} style={styles.benefit}><View style={styles.check}><Feather name="check" size={15} color={colors.onSolid}/></View><Text color="onSolid" style={styles.benefitText}>{label}</Text></View>)}
    </View>
    <Pressable accessibilityRole="link" accessibilityLabel="Explore plans" accessibilityHint="View your Space’s current plan and compare features" onPress={() => router.push("/plan-billing")} style={({pressed}) => [styles.action, pressed && styles.actionPressed]}>
      <Text variant="bodyStrong" color="onAmber" style={styles.actionText}>Explore plans</Text><Feather name="arrow-right" size={20} color={colors.onAmber}/>
    </Pressable>
    <Text variant="caption" color="onSolid" style={styles.note}>See what’s included in each plan</Text>
  </View>;
}

const useStyles = makeStyles(c => StyleSheet.create({
  card: { padding: 20, borderRadius: 28, backgroundColor: c.heroStart, overflow: "hidden", gap: 16 },
  pattern: { position: "absolute", width: 230, height: 230, borderRadius: 115, right: -90, top: -100, backgroundColor: withAlpha(c.onSolid, 0.045) },
  dismiss: { position: "absolute", top: 8, right: 8, zIndex: 1 },
  badge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20, backgroundColor: withAlpha(c.onSolid, 0.12) },
  badgeText: { fontSize: 10, lineHeight: 15, letterSpacing: 1, fontFamily: fonts.semibold },
  heading: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 26, lineHeight: 31, letterSpacing: -0.7 },
  benefits: { gap: 9 },
  benefit: { flexDirection: "row", alignItems: "center", gap: 10 },
  check: { width: 22, height: 22, borderRadius: 7, backgroundColor: withAlpha(c.onSolid, 0.12), alignItems: "center", justifyContent: "center" },
  benefitText: { flex: 1, fontSize: 14, lineHeight: 20 },
  action: { minHeight: 52, borderRadius: 18, backgroundColor: c.brandAmber, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, padding: 12 },
  actionPressed: { backgroundColor: c.brandAmberPressed },
  actionText: { fontSize: 16, lineHeight: 22 },
  note: { textAlign: "center", fontSize: 12, lineHeight: 18 },
}));

import Feather from "@expo/vector-icons/Feather";
import { router, Stack } from "expo-router";
import * as Linking from "expo-linking";
import { useCallback, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Badge, Button, Text } from "@/components/ds";
import { PlanArtCarousel } from "@/features/plan/PlanArtCarousel";
import { CATEGORIES, formatRwf, PAYWALL_BENEFITS, PLANS, priceRwf, STATUS_LABEL, type Interval, type PlanId } from "@/features/plan/catalog";
import { loadPlan } from "@/features/plan/queries";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { formatFullDateTime } from "@/lib/kigali-time";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { planLabel } from "../../../../web/shared/plans";

/** Native commercial plan discovery; checkout and entitlement changes remain disconnected. */
export default function PlanAndBilling() {
  const { colors } = useTheme();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const frameWidth = Math.min(width, 520);
  const { activeId, active } = useActiveSpace();
  const [selected, setSelected] = useState<PlanId>(active?.kind === "organization" ? "business" : "vip");
  const [interval, setInterval] = useState<Interval>("monthly");
  const [compare, setCompare] = useState(false);
  const [sheet, setSheet] = useState<"current" | "selection" | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!activeId) throw new Error("Choose a Space to view its current plan.");
    return loadPlan(activeId);
  }, [activeId]);
  const { data, error, refreshing, refresh } = useQuery(load);
  const plan = PLANS.find(p => p.id === selected)!;
  const total = priceRwf(selected, interval);
  async function legal(path: "billing" | "privacy") {
    setLinkError(null);
    try { await Linking.openURL(path === "billing" ? "https://www.oneledger.me/pricing#pricing-questions" : `${config.apiBaseUrl}/legal/privacy`); }
    catch { setLinkError("Couldn't open that page. Please try again."); }
  }
  return <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
    <Stack.Screen options={{ headerShown: false, title: "Plans" }} />
    <View style={[styles.frame, { width: frameWidth }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close plans" onPress={() => router.back()} style={styles.close}><Feather name="x" size={23} color={colors.textPrimary}/></Pressable>
        <Text variant="caption" color="textSecondary">ONELEDGER PLANS</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="View your current plan" onPress={() => setSheet("current")} style={styles.current}><Text variant="caption">Your plan</Text></Pressable>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <PlanArtCarousel selected={selected} onSelect={setSelected} width={frameWidth}/>
        <View style={styles.brandLine}><Text variant="title" style={styles.brandName} accessibilityRole="header">OneLedger</Text><View style={styles.planBadge}><Text variant="bodyStrong" color="insightInk">{plan.name}</Text></View></View>
        <View style={styles.planTabs} accessibilityRole="tablist">{PLANS.map(item => <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={`${item.name} plan`} accessibilityState={{ selected: selected === item.id }} onPress={() => setSelected(item.id)} style={[styles.planTab, selected === item.id && styles.planTabOn]}><Text variant="label">{item.name}</Text></Pressable>)}</View>
        <View style={styles.benefits}>{PAYWALL_BENEFITS[selected].map(benefit => <View key={benefit.label} style={styles.benefit}>
          <View style={styles.benefitIcon}><Feather name={benefit.icon} size={18} color={colors.accent}/></View>
          <Text style={styles.benefitLabel}>{benefit.label}</Text>
          {benefit.status === "rollout" ? <Badge variant="attention">Limited rollout</Badge> : <Feather name="check-circle" size={20} color={colors.moneyPositive}/>}
        </View>)}</View>
        <Pressable accessibilityRole="button" accessibilityLabel="Compare all plan features" accessibilityState={{ expanded: compare }} onPress={() => setCompare(v => !v)} style={styles.compareButton}><Text variant="caption" color="textSecondary">{compare ? "Hide full comparison" : "Compare all features"}</Text><Feather name={compare ? "chevron-up" : "chevron-down"} size={15} color={colors.textMuted}/></Pressable>
        {compare ? <View style={styles.comparison}>{CATEGORIES.filter(category => category.rows.some(row => row[selected] !== false)).map(category => <View key={category.title} style={styles.category}>
          <Text variant="bodyStrong">{category.title}</Text>
          {category.rows.filter(row => row[selected] !== false).map(row => <View key={row.name} style={styles.comparisonRow}>
            <View style={styles.grow}><Text variant="caption">{row.name}</Text>{typeof row[selected] === "string" ? <Text variant="caption" color="textSecondary">{String(row[selected])}</Text> : null}</View>
            <Text variant="caption" color={row.status === "available" ? "moneyPositive" : "textMuted"}>{STATUS_LABEL[row.status]}</Text>
          </View>)}
        </View>)}</View> : null}
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.periods}>{(["monthly", "yearly"] as const).map(period => <Pressable key={period} accessibilityRole="radio" accessibilityLabel={`${period === "monthly" ? "Monthly" : "Yearly"}, ${formatRwf(priceRwf(selected, period))} per ${period === "monthly" ? "month" : "year"}`} accessibilityState={{ checked: interval === period }} onPress={() => setInterval(period)} style={[styles.period, interval === period && styles.periodOn]}>
          <View style={styles.periodTop}><Text variant="bodyStrong">{period === "monthly" ? "Monthly" : "Yearly"}</Text>{interval === period ? <Feather name="check-circle" size={18} color={colors.brandAmber}/> : null}</View>
          <View style={styles.priceLine}><Text variant="caption" color="textSecondary">RWF</Text><Text tabular style={styles.price}>{priceRwf(selected, period).toLocaleString("en-US")}</Text></View><Text variant="caption" color="textSecondary">per {period === "monthly" ? "month" : "year"}</Text>
        </Pressable>)}</View>
        <Button label={`Continue with ${plan.name}`} fullWidth onPress={() => setSheet("selection")}/>
        <Text variant="caption" color="textSecondary" style={styles.center}>Checkout coming soon · No payment today</Text>
        <View style={styles.legal}><Pressable accessibilityRole="link" accessibilityLabel="Billing details" onPress={() => void legal("billing")} style={styles.legalLink}><Text variant="caption" color="textSecondary">Billing details</Text></Pressable><Text variant="caption" color="textMuted">·</Text><Pressable accessibilityRole="link" accessibilityLabel="Privacy notice" onPress={() => void legal("privacy")} style={styles.legalLink}><Text variant="caption" color="textSecondary">Privacy</Text></Pressable></View>
        {linkError ? <Text variant="caption" color="attention" accessibilityRole="alert">{linkError}</Text> : null}
      </View>
    </View>
    <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
      <View style={styles.scrim}><View accessibilityViewIsModal style={styles.sheet}><ScrollView contentContainerStyle={styles.sheetContent}>
        {sheet === "current" ? <>
          <Text variant="heading" accessibilityRole="header">Your current plan</Text><Text color="textSecondary">{active?.name ?? "This Space"}</Text>
          {data ? <><Text variant="title">{planLabel(data.plan)}{data.onTrial ? " · Trial" : ""}</Text>{data.onTrial && data.trialEndsAt ? <Text variant="caption">Trial ends {formatFullDateTime(data.trialEndsAt)}</Text> : null}<Text variant="caption" color="textSecondary">Your records, exports and account security stay available.</Text>{error ? <Text color="attention">Couldn&apos;t refresh your plan.</Text> : null}</> : error ? <Text color="attention" accessibilityRole="alert">{error}</Text> : <ActivityIndicator accessibilityLabel="Loading your plan" color={colors.brandAmber}/>}
          <Button label={refreshing ? "Refreshing" : !data && error ? "Try again" : "Refresh current plan"} variant="secondary" loading={refreshing} onPress={refresh}/>
        </> : <>
          <Text variant="heading" accessibilityRole="header">Your selection</Text><Text variant="title">OneLedger {plan.name}</Text>
          <View style={styles.summary}><Text>{interval === "monthly" ? "Monthly" : "Yearly"}</Text><Text variant="bodyStrong" tabular>{formatRwf(total)} / {interval === "monthly" ? "month" : "year"}</Text></View>
          <Text color="textSecondary">Checkout is coming soon. Your current plan stays unchanged.</Text>
          <Button label="Payments coming soon" fullWidth disabled />
        </>}
        <Button label="Back to plans" variant="ghost" fullWidth onPress={() => setSheet(null)}/>
      </ScrollView></View></View>
    </Modal>
  </SafeAreaView>;
}

const useStyles = makeStyles(c => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.background }, frame: { flex: 1, alignSelf: "center", maxWidth: "100%" },
  header: { paddingHorizontal: 20, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.borderSubtle },
  current: { minHeight: 44, paddingHorizontal: 14, borderRadius: 24, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 }, body: { paddingTop: 6, paddingBottom: 12, gap: 6 },
  brandLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 20 },
  brandName: { fontSize: 28, lineHeight: 36, fontFamily: fonts.semibold, letterSpacing: -0.8 },
  planBadge: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, backgroundColor: c.insightBg },
  planTabs: { flexDirection: "row", gap: 6, marginHorizontal: 20, marginTop: 10, borderRadius: 24, padding: 4, backgroundColor: c.surface },
  planTab: { flex: 1, minHeight: 44, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  planTabOn: { backgroundColor: c.insightBg }, benefits: { paddingHorizontal: 22, marginTop: 10, gap: 10 },
  benefit: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  benefitIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: c.accentBg },
  benefitLabel: { flex: 1, fontSize: 14, lineHeight: 20 }, grow: { flex: 1 },
  compareButton: { minHeight: 44, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  comparison: { marginHorizontal: 20, padding: 16, backgroundColor: c.surface, borderRadius: 20, gap: 18 },
  category: { gap: 10 }, comparisonRow: { flexDirection: "row", gap: 10, justifyContent: "space-between" },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 0, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.borderSubtle, backgroundColor: c.background },
  periods: { flexDirection: "row", gap: 12 }, period: { flex: 1, padding: 12, gap: 2, borderRadius: 22, borderWidth: 1.5, borderColor: c.borderSubtle, backgroundColor: c.surface },
  periodOn: { borderWidth: 1.5, borderColor: c.brandAmber, backgroundColor: c.insightBg }, periodTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 4 },
  priceLine: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: 4 },
  price: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.5 }, center: { textAlign: "center" },
  legal: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: -8 }, legalLink: { minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center" },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { width: "100%", maxWidth: 520, maxHeight: "85%", alignSelf: "center", backgroundColor: c.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  sheetContent: { padding: 24, gap: 16, paddingBottom: 32 }, summary: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
}));

import Feather from "@expo/vector-icons/Feather";
import { router, Stack } from "expo-router";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import { useCallback, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
import { CATEGORIES, formatRwf, PLANS, priceRwf, STATUS_LABEL, type Interval, type PlanId } from "@/features/plan/catalog";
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
  const { width, height } = useWindowDimensions();
  const artworkHeight = Math.max(128, Math.min((Math.min(width, 520) - 56) * 0.75, height * 0.20));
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
    <StatusBar style="light" />
    <Stack.Screen options={{ headerShown: false, title: "Plans" }} />
    <View style={[styles.frame, { width: frameWidth }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close plans" onPress={() => router.back()} style={styles.close}><Feather name="x" size={23} color={colors.onSolid}/></Pressable>
        <Text variant="caption" color="onSolid">ONELEDGER</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="View your current plan" onPress={() => setSheet("current")} style={styles.current}><Text variant="caption" color="onSolid">Your plan</Text></Pressable>
      </View>
      <ScrollView testID="paywall-details-scroll" style={styles.scroll} contentContainerStyle={styles.body} scrollEnabled nestedScrollEnabled showsVerticalScrollIndicator>
        <View style={styles.intro}><Text variant="title" color="onSolid" accessibilityRole="header" style={styles.headline}>Choose your plan.</Text></View>
        <View style={styles.billing}>{(["monthly", "yearly"] as const).map(period => <Pressable key={period} accessibilityRole="radio" accessibilityLabel={`${period === "monthly" ? "Monthly" : "Yearly"}, ${formatRwf(priceRwf(selected, period))} per ${period === "monthly" ? "month" : "year"}`} accessibilityState={{ checked: interval === period }} onPress={() => setInterval(period)} style={[styles.billingOption, interval === period && styles.billingOn]}><Text variant="label" color={interval === period ? "textPrimary" : "onSolid"}>{period === "monthly" ? "Monthly" : "Yearly"}</Text></Pressable>)}</View>
        <PlanCardCarousel selected={selected} interval={interval} onSelect={setSelected} width={frameWidth} artworkHeight={artworkHeight}/>
        <Pressable accessibilityRole="button" accessibilityLabel="Compare all plan features" accessibilityState={{ expanded: compare }} onPress={() => setCompare(v => !v)} style={styles.compareButton}><Text variant="caption" color="onSolid">{compare ? "Hide full comparison" : "Compare all features"}</Text><Feather name={compare ? "chevron-up" : "chevron-down"} size={15} color={colors.onSolid}/></Pressable>
        {compare ? <View style={styles.comparison}>{CATEGORIES.filter(category => category.rows.some(row => row[selected] !== false)).map(category => <View key={category.title} style={styles.category}>
          <Text variant="bodyStrong">{category.title}</Text>
          {category.rows.filter(row => row[selected] !== false).map(row => <View key={row.name} style={styles.comparisonRow}>
            <View style={styles.grow}><Text variant="caption">{row.name}</Text>{typeof row[selected] === "string" ? <Text variant="caption" color="textSecondary">{String(row[selected])}</Text> : null}</View>
            <Text variant="caption" color={row.status === "available" ? "moneyPositive" : "textMuted"}>{STATUS_LABEL[row.status]}</Text>
          </View>)}
        </View>)}</View> : null}
        <View style={styles.legal}><Pressable accessibilityRole="link" accessibilityLabel="Billing details" onPress={() => void legal("billing")} style={styles.legalLink}><Text variant="caption" color="onSolid">Billing details</Text></Pressable><Text variant="caption" color="onSolid">·</Text><Pressable accessibilityRole="link" accessibilityLabel="Privacy notice" onPress={() => void legal("privacy")} style={styles.legalLink}><Text variant="caption" color="onSolid">Privacy</Text></Pressable></View>
      </ScrollView>
      <View testID="paywall-action-bar" style={styles.footer}>
        <View style={styles.footerSummary} accessibilityLiveRegion="polite"><Text variant="caption" color="onSolid">{plan.name} · {interval === "monthly" ? "Monthly" : "Yearly"}</Text><Text variant="bodyStrong" color="onSolid" tabular>{formatRwf(total)}</Text></View>
        <Button label={`Continue with ${plan.name}`} fullWidth onPress={() => setSheet("selection")}/>
        <Text variant="caption" color="onSolid" style={styles.center}>Checkout coming soon · No payment today</Text>
        {linkError ? <Text variant="caption" color="onSolid" accessibilityRole="alert">{linkError}</Text> : null}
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
  safe: { flex: 1, backgroundColor: c.heroStart }, frame: { flex: 1, alignSelf: "center", maxWidth: "100%" },
  header: { paddingHorizontal: 20, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  current: { minHeight: 44, paddingHorizontal: 14, borderRadius: 24, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 }, body: { paddingBottom: 12, gap: 6, flexGrow: 1 },
  intro: { paddingHorizontal: 24, paddingTop: 4, paddingBottom: 8 },
  headline: { fontSize: 24, lineHeight: 30, letterSpacing: -1, fontFamily: fonts.semibold },
  billing: { flexDirection: "row", marginHorizontal: 24, marginBottom: 12, padding: 4, borderRadius: 28, gap: 4, backgroundColor: "rgba(255,255,255,0.12)" },
  billingOption: { flex: 1, minHeight: 44, borderRadius: 24, alignItems: "center", justifyContent: "center", padding: 8 }, billingOn: { backgroundColor: c.accentBg },
  grow: { flex: 1 }, compareButton: { minHeight: 44, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  comparison: { marginHorizontal: 20, padding: 16, backgroundColor: c.surface, borderRadius: 20, gap: 18 },
  category: { gap: 10 }, comparisonRow: { flexDirection: "row", gap: 10, justifyContent: "space-between" },
  footer: { flexShrink: 0, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.2)", backgroundColor: c.heroStart },
  footerSummary: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 }, center: { textAlign: "center" },
  legal: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: -8 }, legalLink: { minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center" },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { width: "100%", maxWidth: 520, maxHeight: "85%", alignSelf: "center", backgroundColor: c.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  sheetContent: { padding: 24, gap: 16, paddingBottom: 32 }, summary: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 },
}));

import Feather from "@expo/vector-icons/Feather";
import { router, Stack } from "expo-router";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import { useCallback, useContext, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaInsetsContext, SafeAreaView } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { PlanBenefits } from "@/features/plan/PlanBenefits";
import { PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
import { CATEGORIES, formatRwf, MONTHLY_RWF, PLANS, priceRwf, STATUS_LABEL, type Interval, type PlanId } from "@/features/plan/catalog";
import { loadPlan } from "@/features/plan/queries";
import { PLAN_ROOM } from "@/features/plan/rooms";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { formatFullDateTime } from "@/lib/kigali-time";
import { withAlpha } from "@/theme/alpha";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { planLabel } from "../../../../web/shared/plans";

/** Native commercial plan discovery; checkout and entitlement changes remain disconnected. */
export default function PlanAndBilling() {
  const { colors, isDark } = useTheme();
  const styles = useStyles();
  const { width, height, fontScale } = useWindowDimensions();
  // Size from the room between the notch and the home bar, not the whole window.
  const insets = useContext(SafeAreaInsetsContext);
  const usableHeight = height - (insets?.top ?? 0) - (insets?.bottom ?? 0);
  const frameWidth = Math.min(width, 520);
  const short = usableHeight < 720;
  const largeText = fontScale > 1.3;
  // Shorter phones give up some of the box so all four benefits stay in view.
  const tileShare = short ? 0.19 : usableHeight < 750 ? 0.24 : 0.26;
  const tileSize = Math.round(Math.min(frameWidth * 0.6, usableHeight * tileShare));
  const { activeId, active } = useActiveSpace();
  const [selected, setSelected] = useState<PlanId>(active?.kind === "organization" ? "business" : "vip");
  const [interval, setInterval] = useState<Interval>("monthly");
  const [sheet, setSheet] = useState<"current" | "selection" | "compare" | null>(null);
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
  const { room, ink } = PLAN_ROOM[selected];
  const pill = { backgroundColor: withAlpha(colors.textPrimary, 0.07) };
  // With large text or a very short window the price cards scroll, so the button stays on screen.
  const pinPrices = !largeText && usableHeight >= 560;
  const choices = <View style={styles.prices}>{(["monthly", "yearly"] as const).map(period => {
      const on = interval === period;
      const unit = period === "monthly" ? "month" : "year";
      const title = period === "monthly" ? "Monthly" : "Yearly";
      return <Pressable key={period} accessibilityRole="radio" accessibilityLabel={`${title}, ${formatRwf(priceRwf(selected, period))} per ${unit}`} accessibilityState={{ checked: on }} onPress={() => setInterval(period)} style={[styles.price, short && styles.priceShort, on && { borderColor: colors[ink] }]}>
        <View style={styles.priceHead}><Text variant="bodyStrong">{title}</Text><View style={[styles.radio, on && { backgroundColor: colors[ink], borderColor: colors[ink] }]}>{on ? <Feather name="check" size={13} color={colors[room]}/> : null}</View></View>
        {short ? null : <Text variant="caption" color="textSecondary">{period === "monthly" ? "Billed each month" : `12 × ${MONTHLY_RWF[selected].toLocaleString("en-US")}`}</Text>}
        <View style={styles.amountRow}><Text tabular numberOfLines={1} adjustsFontSizeToFit style={styles.amount}>{priceRwf(selected, period).toLocaleString("en-US")}</Text><Text variant="caption" color="textSecondary" style={styles.unit}>RWF / {unit}</Text></View>
      </Pressable>;
    })}</View>;
  const links = <View style={styles.links}>
    <Pressable accessibilityRole="button" accessibilityLabel="Compare all plan features" onPress={() => setSheet("compare")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Compare all features</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Billing details" onPress={() => void legal("billing")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Billing details</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Privacy notice" onPress={() => void legal("privacy")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Privacy</Text></Pressable>
  </View>;
  return <SafeAreaView testID="paywall-room" style={[styles.safe, { backgroundColor: colors[room] }]} edges={["top", "left", "right", "bottom"]}>
    <StatusBar style={isDark ? "light" : "dark"} />
    <Stack.Screen options={{ headerShown: false, title: "Plans" }} />
    <View style={[styles.frame, { width: frameWidth }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close plans" onPress={() => router.back()} style={[styles.close, pill]}><Feather name="x" size={22} color={colors.textPrimary}/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="View your current plan" onPress={() => setSheet("current")} style={[styles.current, pill]}><Text variant="label">Your plan</Text></Pressable>
      </View>
      <ScrollView testID="paywall-details-scroll" style={styles.scroll} contentContainerStyle={styles.body} scrollEnabled nestedScrollEnabled showsVerticalScrollIndicator>
        <PlanCardCarousel selected={selected} onSelect={setSelected} width={frameWidth} tileSize={tileSize}/>
        <PlanBenefits plan={selected} stacked={largeText}/>
        {pinPrices ? null : <View style={styles.scrolled}>{choices}{links}</View>}
      </ScrollView>
      <View testID="paywall-action-bar" style={styles.footer}>
        {pinPrices ? choices : null}
        <PressableScale accessibilityRole="button" accessibilityLabel={`Continue with ${plan.name}`} onPress={() => setSheet("selection")} style={() => styles.cta}><Text variant="bodyStrong" color="onSolid">Continue with {plan.name}</Text></PressableScale>
        <Text variant="caption" style={styles.center}>Checkout coming soon · No payment today</Text>
        {pinPrices ? links : null}
        {linkError ? <Text variant="caption" color="danger" accessibilityRole="alert" style={styles.center}>{linkError}</Text> : null}
      </View>
    </View>
    <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
      <View style={styles.scrim}><View accessibilityViewIsModal style={styles.sheet}><ScrollView contentContainerStyle={styles.sheetContent}>
        {sheet === "current" ? <>
          <Text variant="heading" accessibilityRole="header">Your current plan</Text><Text color="textSecondary">{active?.name ?? "This Space"}</Text>
          {data ? <><Text variant="title">{planLabel(data.plan)}{data.onTrial ? " · Trial" : ""}</Text>{data.onTrial && data.trialEndsAt ? <Text variant="caption">Trial ends {formatFullDateTime(data.trialEndsAt)}</Text> : null}<Text variant="caption" color="textSecondary">Your records, exports and account security stay available.</Text>{error ? <Text color="attention">Couldn&apos;t refresh your plan.</Text> : null}</> : error ? <Text color="attention" accessibilityRole="alert">{error}</Text> : <ActivityIndicator accessibilityLabel="Loading your plan" color={colors.brandAmber}/>}
          <Button label={refreshing ? "Refreshing" : !data && error ? "Try again" : "Refresh current plan"} variant="secondary" loading={refreshing} onPress={refresh}/>
        </> : sheet === "compare" ? <>
          <Text variant="heading" accessibilityRole="header">Everything in {plan.name}</Text>
          {CATEGORIES.filter(category => category.rows.some(row => row[selected] !== false)).map(category => <View key={category.title} style={styles.category}>
            <Text variant="bodyStrong">{category.title}</Text>
            {category.rows.filter(row => row[selected] !== false).map(row => <View key={row.name} style={styles.comparisonRow}>
              <View style={styles.grow}><Text variant="caption">{row.name}</Text>{typeof row[selected] === "string" ? <Text variant="caption" color="textSecondary">{String(row[selected])}</Text> : null}</View>
              <Text variant="caption" color={row.status === "available" ? "moneyPositive" : "textMuted"}>{STATUS_LABEL[row.status]}</Text>
            </View>)}
          </View>)}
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
  safe: { flex: 1 }, frame: { flex: 1, alignSelf: "center", maxWidth: "100%" },
  header: { paddingHorizontal: 20, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  current: { minHeight: 44, paddingHorizontal: 16, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 }, body: { paddingTop: 4, paddingBottom: 12, gap: 6, flexGrow: 1 },
  scrolled: { paddingHorizontal: 20, paddingTop: 8, gap: 8 },
  prices: { flexDirection: "row", gap: 10 },
  price: { flex: 1, minHeight: 92, paddingVertical: 12, paddingHorizontal: 9, gap: 4, justifyContent: "space-between", borderRadius: 22, borderWidth: 2, borderColor: c.borderSubtle, backgroundColor: c.surface },
  priceShort: { minHeight: 0, paddingVertical: 8, borderRadius: 18 },
  priceHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  amountRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 4 },
  amount: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.5 },
  unit: { fontSize: 11 },
  footer: { flexShrink: 0, paddingHorizontal: 20, paddingTop: 8, gap: 8 },
  cta: { minHeight: 52, borderRadius: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, backgroundColor: c.heroStart },
  center: { textAlign: "center" },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 4, marginTop: -6 },
  link: { minHeight: 44, minWidth: 56, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
  grow: { flex: 1 }, category: { gap: 10 }, comparisonRow: { flexDirection: "row", gap: 10, justifyContent: "space-between" },
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { width: "100%", maxWidth: 520, maxHeight: "85%", alignSelf: "center", backgroundColor: c.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  sheetContent: { padding: 24, gap: 16, paddingBottom: 32 }, summary: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 },
}));

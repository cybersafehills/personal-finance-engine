import Feather from "@expo/vector-icons/Feather";
import { router, Stack } from "expo-router";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import { useCallback, useContext, useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaInsetsContext, SafeAreaView } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { restorePurchases, startTrial } from "@/features/plan/billing";
import { PlanBenefits } from "@/features/plan/PlanBenefits";
import { PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
import { CATEGORIES, formatRwf, intervalFor, INTERVALS, offeredIntervals, PLANS, priceRwf, type Interval, type PlanId } from "@/features/plan/catalog";
import { loadPlan } from "@/features/plan/queries";
import { PLAN_ROOM } from "@/features/plan/rooms";
import { TRIAL_DAYS, TRIAL_PITCH, trialEligible } from "@/features/plan/trial";
import { TrialStarted, TrialTimeline } from "@/features/plan/TrialScreens";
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
  // The trial screens sit behind a build switch; without it this screen is unchanged.
  const trialsOn = config.trialPaywall;
  // A plan that is unknown, loading or failed to refresh is never offered a free trial.
  const offerTrial = trialsOn && !error && trialEligible(data);
  const [step, setStep] = useState<{ name: "choose" } | { name: "timeline"; now: number } | { name: "started"; endsAt: string }>({ name: "choose" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const onTimeline = step.name === "timeline";
  useEffect(() => {
    if (!onTimeline) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => { setStep({ name: "choose" }); return true; });
    return () => back.remove();
  }, [onTimeline]);
  async function begin() {
    setStarting(true);
    setStartError(null);
    try {
      const result = await startTrial({ plan: selected, interval });
      if (result.ok) setStep({ name: "started", endsAt: result.endsAt });
      else setStartError(result.message);
    } catch {
      setStartError("Couldn't start your trial. Please try again.");
    } finally {
      setStarting(false);
    }
  }
  async function restore() {
    setLinkError(null);
    try { setLinkError((await restorePurchases()).message); }
    catch { setLinkError("Couldn't restore purchases. Please try again."); }
  }
  const plan = PLANS.find(p => p.id === selected)!;
  const total = priceRwf(selected, interval)!;
  const period = INTERVALS[interval];
  function choosePlan(id: PlanId) {
    setSelected(id);
    // Moving to a plan that isn't sold weekly moves the choice to monthly.
    setInterval(current => intervalFor(id, current));
  }
  async function legal(path: "billing" | "privacy") {
    setLinkError(null);
    try { await Linking.openURL(path === "billing" ? "https://www.oneledger.me/pricing#pricing-questions" : `${config.apiBaseUrl}/legal/privacy`); }
    catch { setLinkError("Couldn't open that page. Please try again."); }
  }
  const { room, ink } = PLAN_ROOM[selected];
  const pill = { backgroundColor: withAlpha(colors.textPrimary, 0.07) };
  // With large text or a very short window the price cards scroll, so the button stays on screen.
  const pinPrices = !largeText && usableHeight >= 560;
  const choices = <View style={[styles.prices, largeText && styles.pricesStacked]}>{offeredIntervals(selected).map(option => {
      const on = interval === option;
      const { label, unit, note } = INTERVALS[option];
      const amount = priceRwf(selected, option)!;
      return <Pressable key={option} accessibilityRole="radio" accessibilityLabel={`${label}, ${formatRwf(amount)} per ${unit}${offerTrial ? `, ${TRIAL_DAYS} days free` : ""}`} accessibilityState={{ checked: on }} onPress={() => setInterval(option)} style={[styles.price, short && styles.priceShort, largeText && styles.priceWide, on && { borderColor: colors[ink] }]}>
        <View style={styles.priceHead}><Text variant="label">{label}</Text><View style={[styles.radio, on && { backgroundColor: colors[ink], borderColor: colors[ink] }]}>{on ? <Feather name="check" size={11} color={colors[room]}/> : null}</View></View>
        {short ? null : <Text variant="caption" color="textSecondary">{note}</Text>}
        <View><Text tabular numberOfLines={1} adjustsFontSizeToFit style={styles.amount}>{amount.toLocaleString("en-US")}</Text><Text variant="caption" color="textSecondary" style={styles.unit}>RWF / {unit}</Text></View>
        {offerTrial ? <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit style={{ color: colors[ink] }}>{TRIAL_DAYS} days free</Text> : null}
      </Pressable>;
    })}</View>;
  const links = <View style={styles.links}>
    <Pressable accessibilityRole="button" accessibilityLabel="Compare all plan features" onPress={() => setSheet("compare")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Compare all features</Text></Pressable>
    {trialsOn ? <Pressable accessibilityRole="button" accessibilityLabel="Restore purchases" onPress={() => void restore()} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Restore purchases</Text></Pressable> : null}
    <Pressable accessibilityRole="link" accessibilityLabel="Billing details" onPress={() => void legal("billing")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Billing details</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Privacy notice" onPress={() => void legal("privacy")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Privacy</Text></Pressable>
  </View>;
  const cta = offerTrial ? `Try ${plan.name} for free` : `Continue with ${plan.name}`;
  const terms = !trialsOn ? "Checkout coming soon · No payment today"
    : offerTrial ? `No payment today · Then ${formatRwf(total)}/${period.unit} · Renews until you cancel`
    : `${formatRwf(total)}/${period.unit} · Renews until you cancel`;
  return <SafeAreaView testID="paywall-room" style={[styles.safe, { backgroundColor: colors[room] }]} edges={["top", "left", "right", "bottom"]}>
    <StatusBar style={isDark ? "light" : "dark"} />
    <Stack.Screen options={{ headerShown: false, title: "Plans" }} />
    <View style={[styles.frame, { width: frameWidth }]}>
      <View style={styles.header}>
        {onTimeline
          ? <Pressable accessibilityRole="button" accessibilityLabel="Back to plan choice" onPress={() => setStep({ name: "choose" })} style={[styles.close, pill]}><Feather name="arrow-left" size={22} color={colors.textPrimary}/></Pressable>
          : <Pressable accessibilityRole="button" accessibilityLabel="Close plans" onPress={() => router.back()} style={[styles.close, pill]}><Feather name="x" size={22} color={colors.textPrimary}/></Pressable>}
        {step.name === "choose" ? <Pressable accessibilityRole="button" accessibilityLabel="View your current plan" onPress={() => setSheet("current")} style={[styles.current, pill]}><Text variant="label">Your plan</Text></Pressable> : null}
      </View>
      {step.name === "timeline" ? <TrialTimeline selection={{ plan: selected, interval }} now={step.now} tileSize={tileSize} busy={starting} error={startError} onStart={() => void begin()}/>
        : step.name === "started" ? <TrialStarted selection={{ plan: selected, interval }} endsAt={step.endsAt} tileSize={tileSize} onDone={() => router.navigate("/")}/>
        : <>
      <ScrollView testID="paywall-details-scroll" style={styles.scroll} contentContainerStyle={styles.body} scrollEnabled nestedScrollEnabled showsVerticalScrollIndicator>
        <PlanCardCarousel selected={selected} onSelect={choosePlan} width={frameWidth} tileSize={tileSize}/>
        {trialsOn ? <View style={styles.pitch}>
          <Text variant="bodyStrong" style={styles.center}>{TRIAL_PITCH[selected].headline}</Text>
          {offerTrial || !short ? <Text variant="caption" color="textSecondary" style={styles.center}>{offerTrial ? `Try it free for ${TRIAL_DAYS} days.` : ""}{short ? "" : `${offerTrial ? " " : ""}${TRIAL_PITCH[selected].pitch}`}</Text> : null}
        </View> : null}
        <PlanBenefits plan={selected} stacked={largeText}/>
        {pinPrices ? null : <View style={styles.scrolled}>{choices}{links}</View>}
      </ScrollView>
      <View testID="paywall-action-bar" style={styles.footer}>
        {pinPrices ? choices : null}
        <PressableScale accessibilityRole="button" accessibilityLabel={cta} onPress={() => { if (offerTrial) { setStartError(null); setLinkError(null); setStep({ name: "timeline", now: Date.now() }); } else setSheet("selection"); }} style={() => styles.cta}><Text variant="bodyStrong" color="onSolid">{cta}</Text></PressableScale>
        <Text variant="caption" style={styles.center}>{terms}</Text>
        {pinPrices ? links : null}
        {linkError ? <Text variant="caption" color="danger" accessibilityRole="alert" style={styles.center}>{linkError}</Text> : null}
      </View>
        </>}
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
            </View>)}
          </View>)}
        </> : <>
          <Text variant="heading" accessibilityRole="header">Your selection</Text><Text variant="title">OneLedger {plan.name}</Text>
          <View style={styles.summary}><Text>{period.label}</Text><Text variant="bodyStrong" tabular>{formatRwf(total)} / {period.unit}</Text></View>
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
  pitch: { paddingHorizontal: 20, gap: 2 },
  scrolled: { paddingHorizontal: 20, paddingTop: 8, gap: 8 },
  prices: { flexDirection: "row", gap: 8 }, pricesStacked: { flexDirection: "column" },
  price: { flex: 1, minHeight: 92, paddingVertical: 12, paddingHorizontal: 8, gap: 4, justifyContent: "space-between", borderRadius: 22, borderWidth: 2, borderColor: c.borderSubtle, backgroundColor: c.surface },
  priceShort: { minHeight: 0, paddingVertical: 8, borderRadius: 18 },
  // Large text gets one choice per row, so no amount is squeezed.
  priceWide: { flex: 0 },
  priceHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  amount: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.5 },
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

import { loadGrowthProfile, loadGrowthPresentation, saveGrowthProfile, markPaywallSeen, type GrowthPresentation } from "@/features/growth/profile";
import { paywallContext, type GrowthProfile } from "../../../../web/shared/growth-profile";
import { resolveSelection } from "@/features/growth/recommendation";
import { TRIAL_PLANS } from "@/features/plan/policy";
import { trackGrowth } from "@/features/growth/analytics";
import Feather from "@expo/vector-icons/Feather";
import { router, Stack, useLocalSearchParams, Redirect } from "expo-router";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaInsetsContext, SafeAreaView } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { DynamicSheet } from "@/components/motion/DynamicSheet";
import { billingAvailable, manageSubscriptionUrl, purchasePlan, restorePurchases, startTrial, storePrice } from "@/features/plan/billing";
import { subscriptionDisclosure, termsUrl } from "@/features/plan/disclosure";
import { PlanBenefits } from "@/features/plan/PlanBenefits";
import { PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
import { CATEGORIES, formatRwf, intervalFor, INTERVALS, offeredIntervals, PLANS, priceRwf, type Interval, type PlanId } from "@/features/plan/catalog";
import { loadPlan } from "@/features/plan/queries";
import { plansVisible } from "@/features/plan/visibility";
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
import { commercialPlanLabel as planLabel } from "../../../../web/shared/growth-profile";

/** Native commercial plan discovery; checkout and entitlement changes remain disconnected. */
export default function PlanAndBillingRoute() {
  const params = useLocalSearchParams();
  // Deep links and saved routes must not reach a plan screen that can't sell.
  if (!plansVisible()) return <Redirect href={params.activation === "android_tracking" ? "/connect" : params.activation === "ios_tracking" ? "/shortcuts" : "/"} />;
  return <PlanAndBilling />;
}

function PlanAndBilling() {
  const params = useLocalSearchParams();
  const context = paywallContext(params.context);
  const activationRoute = params.activation === "android_tracking" ? "/connect" : params.activation === "ios_tracking" ? "/shortcuts" : "/";
  const [presentation, setPresentation] = useState<GrowthPresentation | null>(null);
  const [growth, setGrowth] = useState<GrowthProfile | null>(null);
  const [policyNotice, setPolicyNotice] = useState<string | null>(null);
  const selectionChanged = useRef(false);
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
  const offerTrial = trialsOn && billingAvailable() && TRIAL_PLANS.includes(selected) && !error && trialEligible(data);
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
    try { setLinkError((await restorePurchases()).message); refresh(); }
    catch { setLinkError("Couldn't restore purchases. Please try again."); }
  }
  const [buying, setBuying] = useState(false);
  async function subscribe() {
    setBuying(true);
    setLinkError(null);
    try {
      const result = await purchasePlan({ plan: selected, interval });
      if (result.ok) { setSheet(null); setLinkError("Thank you. Your plan is being updated."); refresh(); }
      else if (!result.cancelled) setLinkError(result.message);
    } finally { setBuying(false); }
  }
  useEffect(() => {
    if (!config.growthOnboarding) return;
    let cancelled = false;
    void Promise.all([loadGrowthProfile(), loadGrowthPresentation()]).then(([profile, assigned]) => {
      if (cancelled || !profile) return;
      setGrowth(profile); setPresentation(assigned);
      if (assigned) trackGrowth("experiment_exposed", { experiment: "paywall_intro", variant: assigned.variant, configuration: `cfg_${assigned.id.replaceAll("-", "")}`, context }, `exposure-${assigned.id}`);
      if (!selectionChanged.current && (context === "onboarding" || context === "marketing")) {
        const resolved = resolveSelection({ explicit: profile.selection, marketing: null, answers: profile.answers });
        setSelected(resolved.plan); setInterval(resolved.interval);
      }
    }).catch(() => {});
    trackGrowth("paywall_viewed", { context }, `paywall-${context}-${Date.now()}`);
    return () => { cancelled = true; };
  }, [context, activeId]);
  const closePlans = useCallback(async () => {
    if (selectionChanged.current && growth && (growth.selection?.plan !== selected || growth.selection?.interval !== interval)) {
      await saveGrowthProfile({ ...growth, selection: { plan: selected, interval }, source: "explicit" }).catch(() => {});
    }
    if (context === "onboarding") {
      try { await markPaywallSeen(); }
      catch { setLinkError("Couldn't save your progress. Try again, or close and return later."); return; }
      trackGrowth("onboarding_completed", { context }, "onboarding-completed");
      router.replace(activationRoute);
    } else router.back();
    trackGrowth("paywall_dismissed", { context, ...(presentation ? {experiment: "paywall_intro" as const, variant: presentation.variant, configuration: `cfg_${presentation.id.replaceAll("-", "")}`} : {}) }, `dismiss-${Date.now()}`);
  }, [growth, selected, interval, context, activationRoute, presentation]);
  useEffect(() => {
    if (context !== "onboarding" || onTimeline) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => { void closePlans(); return true; });
    return () => back.remove();
  }, [context, onTimeline, closePlans]);
  const plan = PLANS.find(p => p.id === selected)!;
  const total = priceRwf(selected, interval)!;
  const period = INTERVALS[interval];
  function choosePlan(id: PlanId) {
    selectionChanged.current = true;
    setSelected(id);
    setPolicyNotice(id === "business" && interval === "weekly" ? "Business is offered monthly or yearly. Billing changed to monthly." : null);
    trackGrowth("paywall_plan_selected", { plan: id, context }, `paywall-plan-${Date.now()}`);
    // Moving to a plan that isn't sold weekly moves the choice to monthly.
    setInterval(current => intervalFor(id, current));
  }
  async function legal(path: "billing" | "privacy" | "terms" | "manage") {
    setLinkError(null);
    try { await Linking.openURL(path === "billing" ? "https://www.oneledger.me/pricing#pricing-questions" : path === "terms" ? termsUrl() : path === "manage" ? manageSubscriptionUrl() : `${config.apiBaseUrl}/legal/privacy`); }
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
      return <Pressable key={option} accessibilityRole="radio" accessibilityLabel={`${label}, ${formatRwf(amount)} per ${unit}${offerTrial ? `, ${TRIAL_DAYS} days free` : ""}`} accessibilityState={{ checked: on }} onPress={() => { selectionChanged.current = true; setInterval(option); trackGrowth("paywall_interval_selected", { interval: option, context }, `interval-${Date.now()}`); }} style={[styles.price, short && styles.priceShort, largeText && styles.priceWide, on && { borderColor: colors[ink] }]}>
        <View style={styles.priceHead}><Text variant="label">{label}</Text><View style={[styles.radio, on && { backgroundColor: colors[ink], borderColor: colors[ink] }]}>{on ? <Feather name="check" size={11} color={colors[room]}/> : null}</View></View>
        {short ? null : <Text variant="caption" color="textSecondary">{note}</Text>}
        <View><Text tabular numberOfLines={1} adjustsFontSizeToFit style={styles.amount}>{amount.toLocaleString("en-US")}</Text><Text variant="caption" color="textSecondary" style={styles.unit}>RWF / {unit}</Text></View>
        {offerTrial ? <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit style={{ color: colors[ink] }}>{TRIAL_DAYS} days free</Text> : null}
      </Pressable>;
    })}</View>;
  const links = <View style={styles.links}>
    <Pressable accessibilityRole="button" accessibilityLabel="Compare all plan features" onPress={() => setSheet("compare")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Compare all features</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Restore purchases" onPress={() => void restore()} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Restore purchases</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Terms of Use" onPress={() => void legal("terms")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Terms of Use</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Billing details" onPress={() => void legal("billing")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Billing details</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Privacy notice" onPress={() => void legal("privacy")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Privacy</Text></Pressable>
  </View>;
  const cta = offerTrial ? `Try ${plan.name} for free` : `Continue with ${plan.name}`;
  const live = billingAvailable();
  const store = Platform.OS === "android" ? "google" : "apple";
  const disclosure = subscriptionDisclosure({ plan: selected, interval }, { storePrice: storePrice({ plan: selected, interval }), trialDays: offerTrial ? TRIAL_DAYS : null, store });
  // Live: the price, period and automatic renewal sit beside the button (Guideline 3.1.2).
  const terms = live ? `${disclosure[1]} Renews automatically until cancelled.` : "Checkout coming soon · No payment today";
  return <SafeAreaView testID="paywall-room" style={[styles.safe, { backgroundColor: colors[room] }]} edges={["top", "left", "right", "bottom"]}>
    <StatusBar style={isDark ? "light" : "dark"} />
    <Stack.Screen options={{ headerShown: false, title: "Plans" }} />
    <View style={[styles.frame, { width: frameWidth }]}>
      <View style={styles.header}>
        {onTimeline
          ? <Pressable accessibilityRole="button" accessibilityLabel="Back to plan choice" onPress={() => setStep({ name: "choose" })} style={[styles.close, pill]}><Feather name="arrow-left" size={22} color={colors.textPrimary}/></Pressable>
          : <Pressable accessibilityRole="button" accessibilityLabel="Close plans" onPress={() => void closePlans()} style={[styles.close, pill]}><Feather name="x" size={22} color={colors.textPrimary}/></Pressable>}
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
        {growth && (context === "onboarding" || context === "marketing") ? <View style={styles.pitch}><Text variant="bodyStrong">{presentation?.variant === "value" ? "Your next step toward clearer finances" : "A plan for your next steps"}</Text><Text color="textSecondary">{resolveSelection({ explicit: growth.selection, marketing: null, answers: growth.answers }).reason}</Text></View> : null}
        {policyNotice ? <Text accessibilityLiveRegion="polite" style={styles.center}>{policyNotice}</Text> : null}
        <PlanBenefits plan={selected} stacked={largeText}/>
        {pinPrices ? null : <View style={styles.scrolled}>{choices}{links}</View>}
      </ScrollView>
      <View testID="paywall-action-bar" style={styles.footer}>
        {pinPrices ? choices : null}
        <PressableScale accessibilityRole="button" accessibilityLabel={cta} onPress={() => { if (offerTrial) { setStartError(null); setLinkError(null); setStep({ name: "timeline", now: Date.now() }); } else setSheet("selection"); }} style={() => styles.cta}><Text variant="bodyStrong" color="onSolid">{cta}</Text></PressableScale>
        <Text variant="caption" style={styles.center}>{terms}</Text>
        {context === "onboarding" ? <Button label="Continue to my finances" variant="ghost" onPress={() => void closePlans()} /> : null}
        {pinPrices ? links : null}
        {linkError ? <Text variant="caption" color="danger" accessibilityRole="alert" style={styles.center}>{linkError}</Text> : null}
      </View>
        </>}
    </View>
    <DynamicSheet visible={sheet !== null} onClose={() => setSheet(null)} expandable={sheet === "compare"} contentStyle={styles.sheetContent}>
        {sheet === "current" ? <>
          <Text variant="heading" accessibilityRole="header">Your current plan</Text><Text color="textSecondary">{active?.name ?? "This Space"}</Text>
          {data ? <><Text variant="title">{planLabel(data.plan)}{data.onTrial ? " · Trial" : ""}</Text>{data.onTrial && data.trialEndsAt ? <Text variant="caption">Trial ends {formatFullDateTime(data.trialEndsAt)}</Text> : null}<Text variant="caption" color="textSecondary">Your records, exports and account security stay available.</Text>{error ? <Text color="attention">Couldn&apos;t refresh your plan.</Text> : null}</> : error ? <Text color="attention" accessibilityRole="alert">{error}</Text> : <ActivityIndicator accessibilityLabel="Loading your plan" color={colors.brandAmber}/>}
          <Button label={refreshing ? "Refreshing" : !data && error ? "Try again" : "Refresh current plan"} variant="secondary" loading={refreshing} onPress={refresh}/>
          {live ? <Button label="Manage subscription" variant="ghost" onPress={() => void legal("manage")}/> : null}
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
          {live ? <>
            {disclosure.slice(2).map(line => <Text key={line} variant="caption" color="textSecondary">{line}</Text>)}
            <Button label={buying ? "Subscribing" : `Subscribe to ${plan.name}`} fullWidth loading={buying} onPress={() => void subscribe()} />
          </> : <>
            <Text color="textSecondary">Checkout is coming soon. Your current plan stays unchanged.</Text>
            <Button label="Payments coming soon" fullWidth disabled />
          </>}
        </>}
        <Button label="Back to plans" variant="ghost" fullWidth onPress={() => setSheet(null)}/>
    </DynamicSheet>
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
  sheetContent: { paddingHorizontal: 24, gap: 16 }, summary: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 },
}));

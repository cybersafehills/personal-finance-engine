import { loadGrowthProfile, loadGrowthPresentation, saveGrowthProfile, markPaywallSeen, type GrowthPresentation } from "@/features/growth/profile";
import { paywallContext, type GrowthProfile } from "../../../../web/shared/growth-profile";
import { resolveSelection } from "@/features/growth/recommendation";
import { trackGrowth } from "@/features/growth/analytics";
import Feather from "@expo/vector-icons/Feather";
import { router, Stack, useLocalSearchParams, Redirect } from "expo-router";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaInsetsContext, SafeAreaView } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { DynamicSheet } from "@/components/motion/DynamicSheet";
import { manageSubscription, purchasePlan, restorePurchases, storeOffer } from "@/features/plan/billing";
import { useBilling } from "@/features/plan/use-billing";
import { SUBSCRIPTIONS_PAGE, subscriptionDisclosure } from "@/features/plan/disclosure";
import { PlanOverview } from "@/features/plan/PlanOverview";
import { PlanBenefits } from "@/features/plan/PlanBenefits";
import { PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
import { CATEGORIES, intervalFor, INTERVALS, offeredIntervals, PLANS, type Interval, type PlanId } from "@/features/plan/catalog";
import { CREDIT_LABELS, COUNT_LABELS, PRICING_POLICY, publicPlanForStored, friendCreditsLine } from "../../../../web/shared/pricing-policy";
import { loadPlan, loadCredits } from "@/features/plan/queries";
import { plansVisible } from "@/features/plan/visibility";
import { PLAN_ROOM } from "@/features/plan/rooms";
import { TRIAL_PITCH } from "@/features/plan/trial";
import { TrialStarted, TrialTimeline } from "@/features/plan/TrialScreens";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { formatFullDateTime } from "@/lib/kigali-time";
import { withAlpha } from "@/theme/alpha";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { commercialPlanLabel as planLabel } from "../../../../web/shared/growth-profile";

/** Height of everything on the plans screen except the mascot box, at ordinary text size. */
const BESIDE_TILE = 618;

/**
 * The plans screen. Every price, trial and purchase comes from the store (billing.ts); the server
 * decides access. Nothing here unlocks anything.
 */
export default function PlanAndBillingRoute() {
  const params = useLocalSearchParams();
  useBilling();
  // Deep links and saved routes must not reach a plan screen that can't sell.
  if (!plansVisible()) {
    if (params.context === "onboarding") return <Redirect href={params.activation === "android_tracking" ? "/connect" : params.activation === "ios_tracking" ? "/shortcuts" : "/"} />;
    return <PlanOverview />;
  }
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
  // The box gives up room first, so all four benefits stay in view above the pinned prices.
  const tileRoom = short ? usableHeight * 0.19 : Math.max(usableHeight * 0.19, Math.min(usableHeight * 0.26, usableHeight - BESIDE_TILE));
  const tileSize = Math.round(Math.min(frameWidth * 0.6, tileRoom));
  const { activeId, active } = useActiveSpace();
  const [selected, setSelected] = useState<PlanId>(active?.kind === "organization" ? "business" : "vip");
  const [interval, setInterval] = useState<Interval>("monthly");
  const [sheet, setSheet] = useState<"current" | "selection" | "compare" | "free" | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const setLinkError = (text: string | null) => setNotice(text ? { text, bad: true } : null);
  const billing = useBilling();
  const load = useCallback(async () => {
    if (!activeId) throw new Error("Choose a Space to view its current plan.");
    const [plan, credits] = await Promise.all([loadPlan(activeId), loadCredits(activeId).catch(() => null)]);
    return { ...plan, credits };
    // Read again when the store or the server reports a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, billing]);
  const { data, error, refreshing, refresh } = useQuery(load);
  const offer = storeOffer({ plan: selected, interval });
  // Only the store knows whether this person still has a free trial.
  const offerTrial = offer !== null && offer.trialDays !== null;
  const [step, setStep] = useState<{ name: "choose" } | { name: "timeline"; now: number } | { name: "started"; endsAt: string }>({ name: "choose" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const onTimeline = step.name === "timeline";
  useEffect(() => {
    if (!onTimeline) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => { setStep({ name: "choose" }); return true; });
    return () => back.remove();
  }, [onTimeline]);
  /** One path for a trial and for a paid plan; Apple's sheet shows which one it is. */
  async function buy() {
    setStarting(true);
    setStartError(null);
    setNotice(null);
    try {
      const result = await purchasePlan({ plan: selected, interval }, activeId);
      if (result.status === "cancelled") return;
      if (result.status === "failed") { setStartError(result.message); return; }
      refresh();
      if (result.status === "confirmed" && result.trialEndsAt) { setSheet(null); setStep({ name: "started", endsAt: result.trialEndsAt }); return; }
      setSheet(null);
      setStep({ name: "choose" });
      setNotice({ bad: false, text: result.status === "confirmed" ? `You're on OneLedger ${plan.name}. Thank you.`
        : result.status === "pending" ? "Waiting for approval. Your plan starts once the purchase is approved. Nothing is charged before that."
        : result.status === "scheduled" ? `Your current plan stays until it renews, then changes to ${plan.name}.`
        : result.message });
    } catch {
      setStartError("Couldn't complete that. If you were charged, your plan will update by itself.");
    } finally {
      setStarting(false);
    }
  }
  async function restore() {
    setNotice(null);
    try { const { message, restored } = await restorePurchases(); setNotice({ text: message, bad: !restored }); refresh(); }
    catch { setLinkError("Couldn't restore purchases. Please try again."); }
  }
  async function manage() {
    setSheet(null);
    try { await manageSubscription(); refresh(); }
    catch { await Linking.openURL(SUBSCRIPTIONS_PAGE).catch(() => setLinkError("Open the Settings app, tap your name, then Subscriptions.")); }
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
  const period = INTERVALS[interval];
  function choosePlan(id: PlanId) {
    setStartError(null);
    selectionChanged.current = true;
    setSelected(id);
    setPolicyNotice(id === "business" && interval === "weekly" ? "Business is offered monthly or yearly. Billing changed to monthly." : null);
    trackGrowth("paywall_plan_selected", { plan: id, context }, `paywall-plan-${Date.now()}`);
    // Moving to a plan that isn't sold weekly moves the choice to monthly.
    setInterval(current => intervalFor(id, current));
  }
  async function legal(path: "privacy" | "terms") {
    setLinkError(null);
    try { await Linking.openURL(`${config.apiBaseUrl}/legal/${path}`); }
    catch { setLinkError("Couldn't open that page. Please try again."); }
  }
  const { room, ink } = PLAN_ROOM[selected];
  const pill = { backgroundColor: withAlpha(colors.textPrimary, 0.07) };
  // With large text or a very short window the price cards scroll, so the button stays on screen.
  const pinPrices = !largeText && usableHeight >= 560;
  const choices = <View style={[styles.prices, largeText && styles.pricesStacked]}>{offeredIntervals(selected).map(option => {
      const on = interval === option;
      const { label, unit, note } = INTERVALS[option];
      const deal = storeOffer({ plan: selected, interval: option });
      const free = deal?.trialDays ? `${deal.trialDays} days free` : null;
      return <Pressable key={option} accessibilityRole="radio" accessibilityLabel={`${label}, ${deal ? `${deal.price} per ${unit}` : "not available right now"}${free ? `, ${free}` : ""}`} accessibilityState={{ checked: on }} onPress={() => { selectionChanged.current = true; setInterval(option); trackGrowth("paywall_interval_selected", { interval: option, context }, `interval-${Date.now()}`); }} style={[styles.price, short && styles.priceShort, largeText && styles.priceWide, on && { borderColor: colors[ink] }]}>
        <View style={styles.priceHead}><Text variant="label">{label}</Text><View style={[styles.radio, on && { backgroundColor: colors[ink], borderColor: colors[ink] }]}>{on ? <Feather name="check" size={11} color={colors[room]}/> : null}</View></View>
        {short ? null : <Text variant="caption" color="textSecondary">{note}</Text>}
        <View><Text tabular numberOfLines={1} adjustsFontSizeToFit style={styles.amount}>{deal?.price ?? "—"}</Text><Text variant="caption" color="textSecondary" style={styles.unit}>per {unit}</Text></View>
        {free ? <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit style={{ color: colors[ink] }}>{free}</Text> : null}
      </Pressable>;
    })}</View>;
  const links = <View style={styles.links}>
    <Pressable accessibilityRole="button" accessibilityLabel="View Free plan" onPress={() => setSheet("free")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Free plan</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Compare all plan features" onPress={() => setSheet("compare")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Compare all features</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Restore purchases" onPress={() => void restore()} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Restore purchases</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Terms of Use" onPress={() => void legal("terms")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Terms</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel="Privacy notice" onPress={() => void legal("privacy")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>Privacy</Text></Pressable>
  </View>;
  const cta = offerTrial ? `Try ${plan.name} for free` : `Continue with ${plan.name}`;
  const disclosure = offer ? subscriptionDisclosure({ plan: selected, interval }, offer) : null;
  // The price, the period and the automatic renewal always sit beside the button.
  const terms = disclosure ? disclosure.headline : "This option isn't available in the App Store right now.";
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
      {step.name === "timeline" && offer ? <TrialTimeline selection={{ plan: selected, interval }} offer={offer} now={step.now} tileSize={tileSize} busy={starting} error={startError} onStart={() => void buy()} onTerms={() => void legal("terms")} onPrivacy={() => void legal("privacy")}/>
        : step.name === "started" ? <TrialStarted selection={{ plan: selected, interval }} price={offer?.price ?? null} endsAt={step.endsAt} tileSize={tileSize} onDone={() => router.navigate("/")}/>
        : <>
      <ScrollView testID="paywall-details-scroll" style={styles.scroll} contentContainerStyle={styles.body} scrollEnabled nestedScrollEnabled showsVerticalScrollIndicator>
        <PlanCardCarousel selected={selected} onSelect={choosePlan} width={frameWidth} tileSize={tileSize}/>
        <View style={styles.pitch}>
          <Text variant="bodyStrong" style={styles.center}>{TRIAL_PITCH[selected].headline}</Text>
          {offerTrial || !short ? <Text variant="caption" color="textSecondary" style={styles.center}>{offerTrial ? `Try it free for ${offer.trialDays} days.` : ""}{short ? "" : `${offerTrial ? " " : ""}${TRIAL_PITCH[selected].pitch}`}</Text> : null}
        </View>
        {growth && (context === "onboarding" || context === "marketing") ? <View style={styles.pitch}><Text variant="bodyStrong">{presentation?.variant === "value" ? "Your next step toward clearer finances" : "A plan for your next steps"}</Text><Text color="textSecondary">{resolveSelection({ explicit: growth.selection, marketing: null, answers: growth.answers }).reason}</Text></View> : null}
        {policyNotice ? <Text accessibilityLiveRegion="polite" style={styles.center}>{policyNotice}</Text> : null}
        <PlanBenefits plan={selected} stacked={largeText}/>
        {pinPrices ? null : <View style={styles.scrolled}>{choices}{links}</View>}
      </ScrollView>
      <View testID="paywall-action-bar" style={styles.footer}>
        {pinPrices ? choices : null}
        <PressableScale accessibilityRole="button" accessibilityLabel={cta} accessibilityState={{ disabled: !offer }} disabled={!offer} onPress={() => { setStartError(null); setNotice(null); if (offerTrial) { setStep({ name: "timeline", now: Date.now() }); } else setSheet("selection"); }} style={() => [styles.cta, !offer && styles.ctaOff]}><Text variant="bodyStrong" color="onSolid">{cta}</Text></PressableScale>
        <Text variant="caption" style={styles.center}>{terms}</Text>
        {context === "onboarding" || data?.plan === "free" ? <Button label="Continue with Free" variant="ghost" onPress={() => void closePlans()} /> : null}
        {pinPrices ? links : null}
        {notice ? <Text variant="caption" color={notice.bad ? "danger" : "textPrimary"} accessibilityRole="alert" style={styles.center}>{notice.text}</Text> : null}
      </View>
        </>}
    </View>
    <DynamicSheet visible={sheet !== null} onClose={() => setSheet(null)} expandable={sheet === "compare"} contentStyle={styles.sheetContent}>
        {sheet === "current" ? <>
          <Text variant="heading" accessibilityRole="header">Your current plan</Text><Text color="textSecondary">{active?.name ?? "This Space"}</Text>
          {data ? <><Text variant="title">{planLabel(data.plan)}{data.onTrial && !data.granted ? " · Trial" : ""}</Text>{data.onTrial && data.trialEndsAt ? <Text variant="caption">Trial ends {formatFullDateTime(data.trialEndsAt)}</Text> : null}<Text variant="caption" color="textSecondary">Your records, exports and account security stay available.</Text>{data.granted ? <Text variant="caption">{data.granted.earned ? "You earned" : "OneLedger has given this Space"} {planLabel(data.granted.plan)} free of charge{data.granted.earned ? " through an invitation" : ""}{data.granted.endsAt ? ` until ${formatFullDateTime(data.granted.endsAt)}` : ""}.{data.storedPlan !== "free" ? " Your paid subscription is separate and continues until you cancel it." : ""}</Text> : null}{error ? <Text color="attention">Couldn&apos;t refresh your plan.</Text> : null}</> : error ? <Text color="attention" accessibilityRole="alert">{error}</Text> : <ActivityIndicator accessibilityLabel="Loading your plan" color={colors.brandAmber}/>}
          {data && <View style={styles.category}>
            <Text variant="bodyStrong">Monthly credits</Text>
            {data.credits?.enforced && <Text variant="caption">Refreshes {formatFullDateTime(data.credits.refresh_at)}</Text>}
            {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <View key={kind} style={styles.comparisonRow}>
              <Text variant="caption" style={styles.grow}>{CREDIT_LABELS[kind]}</Text><Text variant="caption">{data.credits?.enforced && data.credits.credits[kind] ? `${data.credits.credits[kind].remaining} / ${data.credits.credits[kind].limit} left` : PRICING_POLICY[publicPlanForStored(data.plan)].credits[kind]}</Text>
            </View>)}
            {friendCreditsLine(data.credits) ? <Text variant="caption" color="textMuted">{friendCreditsLine(data.credits)}</Text> : null}
            <Text variant="bodyStrong">Active allowances</Text>
            {(Object.keys(COUNT_LABELS) as (keyof typeof COUNT_LABELS)[]).map(kind => <View key={kind} style={styles.comparisonRow}><Text variant="caption" style={styles.grow}>{COUNT_LABELS[kind]}</Text><Text variant="caption">{PRICING_POLICY[publicPlanForStored(data.plan)].counts[kind] ?? "Unlimited"}</Text></View>)}
          </View>}
          <Button label={refreshing ? "Refreshing" : !data && error ? "Try again" : "Refresh current plan"} variant="secondary" loading={refreshing} onPress={refresh}/>
          <Button label="Manage or cancel subscription" variant="ghost" onPress={() => void manage()}/>
        </> : sheet === "free" ? <>
          <Text variant="heading" accessibilityRole="header">OneLedger Free · $0</Text>
          <Text color="textSecondary">One active wallet. Upgrade to create budgets and savings goals.</Text>
          {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <View key={kind} style={styles.comparisonRow}><Text variant="caption" style={styles.grow}>{CREDIT_LABELS[kind]} per month</Text><Text variant="caption">{PRICING_POLICY.free.credits[kind]}</Text></View>)}
          {data?.plan === "free" || context === "onboarding" ? <Button label="Continue with Free" onPress={() => { setSheet(null); void closePlans(); }} /> : <Button label="Manage subscription" variant="secondary" onPress={() => void manage()} />}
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
          <View style={styles.summary}><Text>{period.label}</Text><Text variant="bodyStrong" tabular>{offer ? `${offer.price} / ${period.unit}` : "Not available"}</Text></View>
          {disclosure?.details.map(line => <Text key={line} variant="caption" color="textSecondary">{line}</Text>)}
          {startError ? <Text variant="caption" color="danger" accessibilityRole="alert">{startError}</Text> : null}
          <Button label={starting ? "Subscribing" : `Subscribe to ${plan.name}`} fullWidth loading={starting} disabled={!offer} onPress={() => void buy()} />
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
  ctaOff: { opacity: 0.4 },
  center: { textAlign: "center" },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: -6 },
  // Narrow enough for all four links to share one row on a 390-point phone.
  link: { minHeight: 44, minWidth: 44, paddingHorizontal: 3, alignItems: "center", justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
  grow: { flex: 1 }, category: { gap: 10 }, comparisonRow: { flexDirection: "row", gap: 10, justifyContent: "space-between" },
  sheetContent: { paddingHorizontal: 24, gap: 16 }, summary: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 },
}));

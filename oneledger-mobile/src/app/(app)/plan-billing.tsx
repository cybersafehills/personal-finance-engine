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
import { CATEGORIES, intervalFor, offeredIntervals, PLANS, type Interval, type PlanId } from "@/features/plan/catalog";
import { CREDIT_LABELS, COUNT_LABELS, PRICING_POLICY, publicPlanForStored } from "../../../../web/shared/pricing-policy";
import { loadPlan, loadCredits } from "@/features/plan/queries";
import { plansVisible } from "@/features/plan/visibility";
import { PLAN_ROOM } from "@/features/plan/rooms";
import { trialPitch } from "@/features/plan/trial";
import { TrialStarted, TrialTimeline } from "@/features/plan/TrialScreens";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { formatFullDateTime } from "@/lib/kigali-time";
import { withAlpha } from "@/theme/alpha";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { commercialPlanLabel } from "../../../../web/shared/growth-profile";
import { getMessages, useMessages } from "@/i18n/messages";

/** The plan's name as sold; Free and "Plan unavailable" follow the chosen language. */
function planLabel(tier: string): string {
  const label = commercialPlanLabel(tier);
  const m = getMessages().growth.plan;
  return label === "Free" ? m.free : label === "Plan unavailable" ? m.unavailable : label;
}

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
  const messages = useMessages();
  const t = messages.account.planBilling;
  const g = messages.growth.plan;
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
    if (!activeId) throw new Error(getMessages().account.planBilling.chooseSpace);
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
      setNotice({ bad: false, text: result.status === "confirmed" ? t.youreOn(plan.name)
        : result.status === "pending" ? t.pending
        : result.status === "scheduled" ? t.scheduled(plan.name)
        : result.message });
    } catch {
      setStartError(t.completeFailed);
    } finally {
      setStarting(false);
    }
  }
  async function restore() {
    setNotice(null);
    try { const { message, restored } = await restorePurchases(); setNotice({ text: message, bad: !restored }); refresh(); }
    catch { setLinkError(t.restoreFailed); }
  }
  async function manage() {
    setSheet(null);
    try { await manageSubscription(); refresh(); }
    catch { await Linking.openURL(SUBSCRIPTIONS_PAGE).catch(() => setLinkError(t.openSettings)); }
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
      catch { setLinkError(t.progressFailed); return; }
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
  const period = { label: messages.plans.intervals[interval], unit: messages.plans.units[interval] };
  function choosePlan(id: PlanId) {
    setStartError(null);
    selectionChanged.current = true;
    setSelected(id);
    setPolicyNotice(id === "business" && interval === "weekly" ? t.businessMonthly : null);
    trackGrowth("paywall_plan_selected", { plan: id, context }, `paywall-plan-${Date.now()}`);
    // Moving to a plan that isn't sold weekly moves the choice to monthly.
    setInterval(current => intervalFor(id, current));
  }
  async function legal(path: "privacy" | "terms") {
    setLinkError(null);
    try { await Linking.openURL(`${config.apiBaseUrl}/legal/${path}`); }
    catch { setLinkError(t.pageFailed); }
  }
  const { room, ink } = PLAN_ROOM[selected];
  const pill = { backgroundColor: withAlpha(colors.textPrimary, 0.07) };
  // With large text or a very short window the price cards scroll, so the button stays on screen.
  const pinPrices = !largeText && usableHeight >= 560;
  const choices = <View style={[styles.prices, largeText && styles.pricesStacked]}>{offeredIntervals(selected).map(option => {
      const on = interval === option;
      const label = messages.plans.intervals[option], unit = messages.plans.units[option], note = t.notes[option];
      const deal = storeOffer({ plan: selected, interval: option });
      const free = deal?.trialDays ? t.daysFree(deal.trialDays) : null;
      return <Pressable key={option} accessibilityRole="radio" accessibilityLabel={t.intervalA11y(label, deal?.price ?? null, unit, free)} accessibilityState={{ checked: on }} onPress={() => { selectionChanged.current = true; setInterval(option); trackGrowth("paywall_interval_selected", { interval: option, context }, `interval-${Date.now()}`); }} style={[styles.price, short && styles.priceShort, largeText && styles.priceWide, on && { borderColor: colors[ink] }]}>
        <View style={styles.priceHead}><Text variant="label">{label}</Text><View style={[styles.radio, on && { backgroundColor: colors[ink], borderColor: colors[ink] }]}>{on ? <Feather name="check" size={11} color={colors[room]}/> : null}</View></View>
        {short ? null : <Text variant="caption" color="textSecondary">{note}</Text>}
        <View><Text tabular numberOfLines={1} adjustsFontSizeToFit style={styles.amount}>{deal?.price ?? "—"}</Text><Text variant="caption" color="textSecondary" style={styles.unit}>{t.perUnit(unit)}</Text></View>
        {free ? <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit style={{ color: colors[ink] }}>{free}</Text> : null}
      </Pressable>;
    })}</View>;
  const links = <View style={styles.links}>
    <Pressable accessibilityRole="button" accessibilityLabel={t.viewFree} onPress={() => setSheet("free")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>{t.freePlan}</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t.compareA11y} onPress={() => setSheet("compare")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>{t.compare}</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t.restore} onPress={() => void restore()} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>{t.restore}</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel={g.termsOfUse} onPress={() => void legal("terms")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>{g.terms}</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel={g.privacyNotice} onPress={() => void legal("privacy")} style={styles.link}><Text variant="caption" color="textSecondary" style={styles.underline}>{g.privacy}</Text></Pressable>
  </View>;
  const cta = offerTrial ? t.tryFree(plan.name) : t.continueWith(plan.name);
  const disclosure = offer ? subscriptionDisclosure({ plan: selected, interval }, offer) : null;
  // The price, the period and the automatic renewal always sit beside the button.
  const terms = disclosure ? disclosure.headline : t.notInStore;
  return <SafeAreaView testID="paywall-room" style={[styles.safe, { backgroundColor: colors[room] }]} edges={["top", "left", "right", "bottom"]}>
    <StatusBar style={isDark ? "light" : "dark"} />
    <Stack.Screen options={{ headerShown: false, title: t.title }} />
    <View style={[styles.frame, { width: frameWidth }]}>
      <View style={styles.header}>
        {onTimeline
          ? <Pressable accessibilityRole="button" accessibilityLabel={t.backToChoice} onPress={() => setStep({ name: "choose" })} style={[styles.close, pill]}><Feather name="arrow-left" size={22} color={colors.textPrimary}/></Pressable>
          : <Pressable accessibilityRole="button" accessibilityLabel={t.close} onPress={() => void closePlans()} style={[styles.close, pill]}><Feather name="x" size={22} color={colors.textPrimary}/></Pressable>}
        {step.name === "choose" ? <Pressable accessibilityRole="button" accessibilityLabel={t.viewCurrent} onPress={() => setSheet("current")} style={[styles.current, pill]}><Text variant="label">{t.yourPlan}</Text></Pressable> : null}
      </View>
      {step.name === "timeline" && offer ? <TrialTimeline selection={{ plan: selected, interval }} offer={offer} now={step.now} tileSize={tileSize} busy={starting} error={startError} onStart={() => void buy()} onTerms={() => void legal("terms")} onPrivacy={() => void legal("privacy")}/>
        : step.name === "started" ? <TrialStarted selection={{ plan: selected, interval }} price={offer?.price ?? null} endsAt={step.endsAt} tileSize={tileSize} onDone={() => router.navigate("/")}/>
        : <>
      <ScrollView testID="paywall-details-scroll" style={styles.scroll} contentContainerStyle={styles.body} scrollEnabled nestedScrollEnabled showsVerticalScrollIndicator>
        <PlanCardCarousel selected={selected} onSelect={choosePlan} width={frameWidth} tileSize={tileSize}/>
        <View style={styles.pitch}>
          <Text variant="bodyStrong" style={styles.center}>{trialPitch(selected).headline}</Text>
          {offerTrial || !short ? <Text variant="caption" color="textSecondary" style={styles.center}>{offerTrial ? t.tryFreeFor(offer.trialDays ?? 0) : ""}{short ? "" : `${offerTrial ? " " : ""}${trialPitch(selected).pitch}`}</Text> : null}
        </View>
        {growth && (context === "onboarding" || context === "marketing") ? <View style={styles.pitch}><Text variant="bodyStrong">{presentation?.variant === "value" ? t.nextStepValue : t.nextStep}</Text><Text color="textSecondary">{resolveSelection({ explicit: growth.selection, marketing: null, answers: growth.answers }).reason}</Text></View> : null}
        {policyNotice ? <Text accessibilityLiveRegion="polite" style={styles.center}>{policyNotice}</Text> : null}
        <PlanBenefits plan={selected} stacked={largeText}/>
        {pinPrices ? null : <View style={styles.scrolled}>{choices}{links}</View>}
      </ScrollView>
      <View testID="paywall-action-bar" style={styles.footer}>
        {pinPrices ? choices : null}
        <PressableScale accessibilityRole="button" accessibilityLabel={cta} accessibilityState={{ disabled: !offer }} disabled={!offer} onPress={() => { setStartError(null); setNotice(null); if (offerTrial) { setStep({ name: "timeline", now: Date.now() }); } else setSheet("selection"); }} style={() => [styles.cta, !offer && styles.ctaOff]}><Text variant="bodyStrong" color="onSolid">{cta}</Text></PressableScale>
        <Text variant="caption" style={styles.center}>{terms}</Text>
        {context === "onboarding" || data?.plan === "free" ? <Button label={t.continueFree} variant="ghost" onPress={() => void closePlans()} /> : null}
        {pinPrices ? links : null}
        {notice ? <Text variant="caption" color={notice.bad ? "danger" : "textPrimary"} accessibilityRole="alert" style={styles.center}>{notice.text}</Text> : null}
      </View>
        </>}
    </View>
    <DynamicSheet visible={sheet !== null} onClose={() => setSheet(null)} expandable={sheet === "compare"} contentStyle={styles.sheetContent}>
        {sheet === "current" ? <>
          <Text variant="heading" accessibilityRole="header">{t.currentTitle}</Text><Text color="textSecondary">{active?.name ?? t.thisSpace}</Text>
          {data ? <><Text variant="title">{planLabel(data.plan)}{data.onTrial && !data.granted ? t.trialSuffix : ""}</Text>{data.onTrial && data.trialEndsAt ? <Text variant="caption">{t.trialEnds(formatFullDateTime(data.trialEndsAt))}</Text> : null}<Text variant="caption" color="textSecondary">{t.staysAvailable}</Text>{data.granted ? <Text variant="caption">{t.granted(data.granted.earned, planLabel(data.granted.plan), data.granted.endsAt ? formatFullDateTime(data.granted.endsAt) : null, data.storedPlan !== "free")}</Text> : null}{error ? <Text color="attention">{t.refreshFailed}</Text> : null}</> : error ? <Text color="attention" accessibilityRole="alert">{error}</Text> : <ActivityIndicator accessibilityLabel={t.loading} color={colors.brandAmber}/>}
          {data && <View style={styles.category}>
            <Text variant="bodyStrong">{g.monthlyCredits}</Text>
            {data.credits?.enforced && <Text variant="caption">{g.refreshes(formatFullDateTime(data.credits.refresh_at))}</Text>}
            {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <View key={kind} style={styles.comparisonRow}>
              <Text variant="caption" style={styles.grow}>{g.credits[kind]}</Text><Text variant="caption">{data.credits?.enforced && data.credits.credits[kind] ? t.left(data.credits.credits[kind].remaining, data.credits.credits[kind].limit) : PRICING_POLICY[publicPlanForStored(data.plan)].credits[kind]}</Text>
            </View>)}
            <Text variant="bodyStrong">{t.activeAllowances}</Text>
            {(Object.keys(COUNT_LABELS) as (keyof typeof COUNT_LABELS)[]).map(kind => <View key={kind} style={styles.comparisonRow}><Text variant="caption" style={styles.grow}>{g.counts[kind] ?? COUNT_LABELS[kind]}</Text><Text variant="caption">{PRICING_POLICY[publicPlanForStored(data.plan)].counts[kind] ?? g.unlimited}</Text></View>)}
          </View>}
          <Button label={refreshing ? t.refreshing : !data && error ? t.tryAgain : t.refreshCurrent} variant="secondary" loading={refreshing} onPress={refresh}/>
          <Button label={t.manageCancel} variant="ghost" onPress={() => void manage()}/>
        </> : sheet === "free" ? <>
          <Text variant="heading" accessibilityRole="header">{t.freeTitle}</Text>
          <Text color="textSecondary">{t.freeBody}</Text>
          {(Object.keys(CREDIT_LABELS) as (keyof typeof CREDIT_LABELS)[]).map(kind => <View key={kind} style={styles.comparisonRow}><Text variant="caption" style={styles.grow}>{t.perMonth(g.credits[kind])}</Text><Text variant="caption">{PRICING_POLICY.free.credits[kind]}</Text></View>)}
          {data?.plan === "free" || context === "onboarding" ? <Button label={t.continueFree} onPress={() => { setSheet(null); void closePlans(); }} /> : <Button label={t.manage} variant="secondary" onPress={() => void manage()} />}
        </> : sheet === "compare" ? <>
          <Text variant="heading" accessibilityRole="header">{t.everything(plan.name)}</Text>
          {CATEGORIES.filter(category => category.rows.some(row => row[selected] !== false)).map(category => <View key={category.title} style={styles.category}>
            <Text variant="bodyStrong">{category.title}</Text>
            {category.rows.filter(row => row[selected] !== false).map(row => <View key={row.name} style={styles.comparisonRow}>
              <View style={styles.grow}><Text variant="caption">{row.name}</Text>{typeof row[selected] === "string" ? <Text variant="caption" color="textSecondary">{String(row[selected])}</Text> : null}</View>
            </View>)}
          </View>)}
        </> : <>
          <Text variant="heading" accessibilityRole="header">{t.selection}</Text><Text variant="title">{t.planName(plan.name)}</Text>
          <View style={styles.summary}><Text>{period.label}</Text><Text variant="bodyStrong" tabular>{offer ? `${offer.price} / ${period.unit}` : t.notAvailable}</Text></View>
          {disclosure?.details.map(line => <Text key={line} variant="caption" color="textSecondary">{line}</Text>)}
          {startError ? <Text variant="caption" color="danger" accessibilityRole="alert">{startError}</Text> : null}
          <Button label={starting ? t.subscribing : t.subscribe(plan.name)} fullWidth loading={starting} disabled={!offer} onPress={() => void buy()} />
        </>}
        <Button label={t.backToPlans} variant="ghost" fullWidth onPress={() => setSheet(null)}/>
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

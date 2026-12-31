import { loadGrowthProfile, loadGrowthPresentation, saveGrowthProfile, markPaywallSeen, type GrowthPresentation } from "@/features/growth/profile";
import { paywallContext, type GrowthProfile } from "../../../../web/shared/growth-profile";
import { resolveSelection } from "@/features/growth/recommendation";
import { trackGrowth } from "@/features/growth/analytics";
import Feather from "@expo/vector-icons/Feather";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as Linking from "expo-linking";
import { StatusBar } from "expo-status-bar";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { Easing, FadeIn, FadeInLeft, FadeInRight, FadeOut, ReduceMotion, withTiming, type EntryAnimationsValues, type LayoutAnimation } from "react-native-reanimated";
import { SafeAreaInsetsContext, SafeAreaView } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { DynamicSheet } from "@/components/motion/DynamicSheet";
import { billingAvailable, canRetryStore, heldSubscription, manageSubscription, purchasePlan, restoreAvailable, restorePurchases, retryStore, storeOffer } from "@/features/plan/billing";
import { useBilling } from "@/features/plan/use-billing";
import { SUBSCRIPTIONS_PAGE, subscriptionDisclosure } from "@/features/plan/disclosure";
import { CurrentPlanDetails } from "@/features/plan/CurrentPlanDetails";
import { PageFade, PAGE_FADE } from "@/features/plan/PageFade";
import { PlanIncludes } from "@/features/plan/PlanIncludes";
import { HandHint } from "@/features/app-experience/HandHint";
import { useDrag } from "@/motion/useDrag";
import { PlanCardCarousel } from "@/features/plan/PlanCardCarousel";
import { intervalFor, offeredIntervals, PLANS, type Interval, type PlanId, type PlanSelection } from "@/features/plan/catalog";
import { loadPlan, loadCredits } from "@/features/plan/queries";
import { FIRST_BALANCE_ROUTE } from "@/features/onboarding/after-setup";
import { planFitsSpace } from "@/features/plan/plan-space";
import { TIER_BY_COMMERCIAL_PLAN } from "../../../../web/shared/billing/tiers";
import { PLAN_ROOM } from "@/features/plan/rooms";
import { familyOf, PERSONAL_PLANS } from "@/features/plan/family";
import { useHardwareBack } from "@/features/journey/useHardwareBack";
import { TrialStarted, TrialTimeline } from "@/features/plan/TrialScreens";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { config } from "@/lib/config";
import { withAlpha } from "@/theme/alpha";
import { LightPaletteScope, makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { useMessages } from "@/i18n";
import { useMotionReduced } from "@/motion/preferences";
import { curve, duration, gesture } from "@/motion/tokens";
import { fullDateTime as formatFullDateTime, intervalLabel, intervalNote, intervalUnit, tierLabel as planLabel } from "@/features/plan/words";

/** Height of everything on the plans screen except the mascot box, at ordinary text size. */
const BESIDE_TILE = 618;

/** Set when the screen is a step of setup: where to go back to, and what comes next. */
export type InSetup = { onBack(): void; onDone(): Promise<string | null> };

/**
 * The plans screen. Every price, trial and purchase comes from the store (billing.ts); the server
 * decides access. Nothing here unlocks anything. Personal and Business are shown apart.
 */
/** Switching plans: slow and soft, so the change reads as one movement. */
const SWITCH = duration.expressive;
const SOFT = Easing.bezier(...curve.enter);

/** How far a finger slides across the page before it moves to the next plan. */
const PAGE_SLIDE = 40;

/** The plan rooms are pale in night mode too: the screen always draws in the light palette. */
export function Paywall({ setup }: { setup?: InSetup }) {
  return <LightPaletteScope><PlanRooms setup={setup} /></LightPaletteScope>;
}

function PlanRooms({ setup }: { setup?: InSetup }) {
  const params = useLocalSearchParams();
  const context = setup ? "onboarding" : paywallContext(params.context);
  const activationRoute = params.activation === "android_tracking" ? "/connect" : params.activation === "ios_tracking" ? "/shortcuts" : params.activation === "first_balance" ? FIRST_BALANCE_ROUTE : "/";
  const [presentation, setPresentation] = useState<GrowthPresentation | null>(null);
  const [growth, setGrowth] = useState<GrowthProfile | null>(null);
  const [policyNotice, setPolicyNotice] = useState<string | null>(null);
  const selectionChanged = useRef(false);
  const { colors, isDark } = useTheme();
  const styles = useStyles();
  const words = useMessages().paid;
  const w = words.paywall;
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
  const { activeId, active, spaces, setActive } = useActiveSpace();
  const [selected, setSelected] = useState<PlanId>(active?.kind === "organization" && context !== "onboarding" ? "business" : "personal");
  const [interval, setInterval] = useState<Interval>("yearly");
  /** The plan the hand points to while it shows; any slide of the page ends it for good. */
  const [hintFor, setHintFor] = useState<string | null>(null);
  const [hintDone, setHintDone] = useState(false);
  const [sheet, setSheet] = useState<"current" | "selection" | "billing" | "space" | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const setLinkError = (text: string | null) => setNotice(text ? { text, bad: true } : null);
  const billing = useBilling();
  const load = useCallback(async () => {
    if (!activeId) throw new Error(w.chooseSpace);
    const [plan, credits] = await Promise.all([loadPlan(activeId), loadCredits(activeId).catch(() => null)]);
    return { ...plan, credits };
    // Read again when the store or the server reports a change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, billing]);
  const { data, error, refreshing, refresh } = useQuery(load);
  // What Apple's own page will show. It can belong to another Space, or to another OneLedger account.
  const [held, setHeld] = useState<PlanSelection | null>(null);
  useEffect(() => {
    let cancelled = false;
    void heldSubscription().then(found => { if (!cancelled) setHeld(found); });
    return () => { cancelled = true; };
  }, [sheet, billing]);
  // Not while the plan is being read again: a purchase that has just landed must not look misplaced.
  const heldElsewhere = held && data && !refreshing && TIER_BY_COMMERCIAL_PLAN[held.plan] !== data.storedPlan ? held : null;
  const heldTier = heldElsewhere ? TIER_BY_COMMERCIAL_PLAN[heldElsewhere.plan] : null;
  /** The person's own Space that has it, when it is one of theirs in this OneLedger account. */
  const [holder, setHolder] = useState<{ tier: string; id: string; name: string } | null>(null);
  const heldBy = holder?.tier === heldTier ? holder : null;
  useEffect(() => {
    if (!heldTier) return;
    let cancelled = false;
    void Promise.all(spaces.filter(s => s.id !== activeId && s.role === "owner").map(async s =>
      (await loadPlan(s.id).catch(() => null))?.storedPlan === heldTier ? s : null,
    )).then(found => {
      const space = found.find(s => s !== null);
      if (!cancelled) setHolder(space ? { tier: heldTier, id: space.id, name: space.name } : null);
    });
    return () => { cancelled = true; };
  }, [heldTier, spaces, activeId]);
  // Apple's page can only change a subscription there is. From a Space without one, "subscribing" there
  // restarts an old subscription for whichever Space or account it was first bought for.
  // Android has no store here, and Apple's page means nothing on it: the sheet says where to go instead.
  const onAndroid = Platform.OS === "android";
  const canManage = !onAndroid && (held !== null || !data || data.storedPlan !== "free");
  const offer = storeOffer({ plan: selected, interval });
  // Only the store knows whether this person still has a free trial.
  const offerTrial = offer !== null && offer.trialDays !== null;
  const [step, setStep] = useState<{ name: "choose" } | { name: "timeline"; now: number } | { name: "started"; endsAt: string }>({ name: "choose" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const onTimeline = step.name === "timeline";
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
      // Setup ends once they have subscribed; there is nothing left to choose.
      if (setup && result.status === "confirmed") { void closePlans(); return; }
      setNotice({ bad: false, text: result.status === "confirmed" ? w.confirmed(plan.name)
        : result.status === "pending" ? w.pendingApproval
        : result.status === "scheduled" ? w.scheduled(plan.name)
        : result.message });
    } catch {
      setStartError(w.buyFailed);
    } finally {
      setStarting(false);
    }
  }
  async function restore() {
    setNotice(null);
    try { const { message, restored } = await restorePurchases(); setNotice({ text: message, bad: !restored }); refresh(); }
    catch { setLinkError(w.restoreFailed); }
  }
  async function manage() {
    setSheet(null);
    try { await manageSubscription(); setHeld(await heldSubscription()); refresh(); }
    catch { await Linking.openURL(SUBSCRIPTIONS_PAGE).catch(() => setLinkError(w.manageFallback)); }
  }
  useEffect(() => {
    if (!config.growthOnboarding) return;
    let cancelled = false;
    void Promise.all([loadGrowthProfile(), loadGrowthPresentation()]).then(([profile, assigned]) => {
      if (cancelled || !profile) return;
      setGrowth(profile); setPresentation(assigned);
      if (assigned) trackGrowth("experiment_exposed", { experiment: "paywall_intro", variant: assigned.variant, configuration: `cfg_${assigned.id.replaceAll("-", "")}`, context }, `exposure-${assigned.id}`);
      // It always opens on Personal. A saved plan they picked themselves only keeps how often to pay.
      if (!selectionChanged.current && (context === "onboarding" || context === "marketing") && profile.source === "explicit") {
        const resolved = resolveSelection({ explicit: profile.selection, marketing: null, answers: profile.answers });
        setInterval(intervalFor("personal", resolved.interval));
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
      catch { setLinkError(w.saveProgressFailed); return; }
      trackGrowth("onboarding_completed", { context }, "onboarding-completed");
      if (setup) { const problem = await setup.onDone(); if (problem) { setLinkError(problem); return; } }
      else router.replace(activationRoute);
    } else router.back();
    trackGrowth("paywall_dismissed", { context, ...(presentation ? {experiment: "paywall_intro" as const, variant: presentation.variant, configuration: `cfg_${presentation.id.replaceAll("-", "")}`} : {}) }, `dismiss-${Date.now()}`);
  }, [growth, selected, interval, context, activationRoute, presentation, w, setup]);
  // Android's back button, only while this page is in front: over it, the Terms close themselves.
  useHardwareBack(onTimeline ? () => setStep({ name: "choose" }) : context === "onboarding" ? () => { if (setup) setup.onBack(); else void closePlans(); } : undefined);
  const plan = PLANS.find(p => p.id === selected)!;
  const heldNote = heldElsewhere ? <View testID="held-elsewhere" style={styles.held}>
    <Text variant="caption" color="attention">{w.heldElsewhere(PLANS.find(p => p.id === heldElsewhere.plan)!.name, intervalLabel(heldElsewhere.interval), heldBy?.name ?? null)}</Text>
    {heldBy ? <Button label={w.space.switchTo(heldBy.name)} variant="secondary" size="sm" onPress={() => { setSheet(null); setActive(heldBy.id); }}/> : null}
  </View> : null;
  const period = { label: intervalLabel(interval), unit: intervalUnit(interval) };
  function choosePlan(id: PlanId) {
    setStartError(null);
    selectionChanged.current = true;
    setSelected(id);
    setPolicyNotice(id === "business" && interval === "weekly" ? w.businessMonthly : null);
    trackGrowth("paywall_plan_selected", { plan: id, context }, `paywall-plan-${Date.now()}`);
    // Moving to a plan that isn't sold weekly moves the choice to monthly.
    setInterval(current => intervalFor(id, current));
  }
  // Read inside the app; coming back finds the same plan and price still chosen.
  const openPrivacy = () => router.push("/privacy-policy");
  const openTerms = () => router.push("/terms-of-use");
  // The page slides between plans of the same family, like the pictures above it.
  const family = familyOf(selected);
  const slide = useDrag({
    claim: (dx, dy) => Math.abs(dx) > gesture.dragSlop && Math.abs(dx) > Math.abs(dy) * 1.5,
    onStart: () => setHintDone(true),
    onMove: () => {},
    onEnd: ({ dx }) => {
      if (Math.abs(dx) < PAGE_SLIDE) return;
      const next = family[family.indexOf(selected) + (dx < 0 ? 1 : -1)];
      if (next) choosePlan(next);
    },
  });
  const { room, ink } = PLAN_ROOM[selected];
  // Moving between plans: the room colour blends across, and the new plan's list slides in from the side it came from.
  const reduced = useMotionReduced();
  // The plan shown now and the one before it, kept in step during render.
  const [moves, setMoves] = useState({ now: selected, before: selected, moved: false });
  if (moves.now !== selected) setMoves({ now: selected, before: moves.now, moved: true });
  const animate = moves.moved && !reduced;
  const order = (id: PlanId) => PLANS.findIndex(p => p.id === id);
  const slideIn = animate ? (order(moves.now) >= order(moves.before) ? FadeInRight : FadeInLeft).duration(SWITCH).easing(SOFT).reduceMotion(ReduceMotion.System) : undefined;
  const blend = (enter: boolean) => reduced ? undefined : (enter ? FadeIn : FadeOut).duration(SWITCH).easing(SOFT).reduceMotion(ReduceMotion.System);
  const pill = { backgroundColor: withAlpha(colors.textPrimary, 0.07) };
  // With large text or a very short window the price cards scroll, so the button stays on screen.
  // Only the store's own price is ever shown. With nothing to buy there are no prices and no button.
  const canBuy = billingAvailable();
  // Someone sent here by a full plan came to pay: a store that was slow or offline is asked again.
  const [asking, setAsking] = useState(false);
  useEffect(() => { if (!billingAvailable()) void retryStore(); }, []);
  const askStore = useCallback(async () => { setAsking(true); await retryStore(); setAsking(false); }, []);
  const shownPrice = (option: Interval): string | null => storeOffer({ plan: selected, interval: option })?.price ?? null;
  const pinPrices = !largeText && usableHeight >= 560;
  const choices = !canBuy ? null : <View style={[styles.prices, largeText && styles.pricesStacked]}>{offeredIntervals(selected).map(option => {
      const on = interval === option;
      const label = intervalLabel(option), unit = intervalUnit(option), note = intervalNote(option);
      const deal = storeOffer({ plan: selected, interval: option });
      const free = deal?.trialDays ? w.daysFree(deal.trialDays) : null;
      return <Pressable key={option} accessibilityRole="radio" accessibilityLabel={w.priceA11y(label, shownPrice(option) ? w.per(shownPrice(option)!, unit) : null, free)} accessibilityHint={option === "yearly" ? w.recommended : undefined} accessibilityState={{ checked: on }} onPress={() => { selectionChanged.current = true; setInterval(option); trackGrowth("paywall_interval_selected", { interval: option, context }, `interval-${Date.now()}`); }} style={[styles.price, short && styles.priceShort, largeText && styles.priceWide, on && { borderColor: colors[ink] }]}>
        {option === "yearly" ? <View style={[styles.recommended, { backgroundColor: colors[ink] }]}><Text variant="caption" numberOfLines={1} style={[styles.fine, styles.recommendedText, { color: colors[room] }]}>{w.recommended}</Text></View> : null}
        <View style={styles.priceHead}><Text variant="label">{label}</Text><View style={[styles.radio, on && { backgroundColor: colors[ink], borderColor: colors[ink] }]}>{on ? <Feather name="check" size={11} color={colors[room]}/> : null}</View></View>
        {short ? null : <Text variant="caption" color="textSecondary">{note}</Text>}
        <View><Text tabular numberOfLines={1} adjustsFontSizeToFit style={styles.amount}>{shownPrice(option) ?? "—"}</Text><Text variant="caption" color="textSecondary" style={styles.unit}>{w.perUnit(unit)}</Text></View>
        {free ? <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit style={{ color: colors[ink] }}>{free}</Text> : null}
      </Pressable>;
    })}</View>;
  // A few small words at the foot of the page, each a full 44 points to touch.
  const links = <View style={styles.links}>
    <Pressable accessibilityRole="button" accessibilityLabel={words.billingTitle} onPress={() => setSheet("billing")} style={styles.link}><Text variant="caption" color="textMuted" style={styles.fine}>{w.billingShort}</Text></Pressable>
    {restoreAvailable() ? <Pressable accessibilityRole="button" accessibilityLabel={w.restore} onPress={() => void restore()} style={styles.link}><Text variant="caption" color="textMuted" style={styles.fine}>{w.restore}</Text></Pressable> : null}
    <Pressable accessibilityRole="link" accessibilityLabel={words.common.privacyNotice} onPress={openPrivacy} style={styles.link}><Text variant="caption" color="textMuted" style={styles.fine}>{words.common.privacy}</Text></Pressable>
    <Pressable accessibilityRole="link" accessibilityLabel={words.common.termsOfUse} onPress={openTerms} style={styles.link}><Text variant="caption" color="textMuted" style={styles.fine}>{words.common.terms}</Text></Pressable>
  </View>;
  const cta = offerTrial ? w.tryFree(plan.name) : w.continueWith(plan.name);
  const disclosure = offer ? subscriptionDisclosure({ plan: selected, interval }, offer) : null;
  // The price, the period and the automatic renewal always sit beside the button.
  // When this device can't buy at all, one honest line instead of prices and a button.
  const terms = disclosure ? disclosure.headline : canBuy ? w.notInStore : words.cannotBuy;
  // A plan this kind of Space can't have is explained here, before Subscribe, with the way to a Space that can.
  const wrongSpace = canBuy && !!active && !planFitsSpace(selected, active.kind);
  const fitting = wrongSpace && !setup ? spaces.filter(s => s.role === "owner" && planFitsSpace(selected, s.kind)) : [];
  const spaceNote = selected !== "business" ? w.space.plusNote : setup ? w.space.businessInSetup : fitting.length ? w.space.businessSwitch : w.space.businessCreate;
  const spaceAction = setup ? null
    : fitting.length === 1 ? { label: w.space.switchTo(fitting[0].name), go: () => setActive(fitting[0].id) }
    : fitting.length > 1 ? { label: w.space.choose, go: () => setSheet("space") }
    // Comes back here once the Space exists, with Business still chosen.
    : selected === "business" ? { label: w.space.create, go: () => router.push({ pathname: "/create-space", params: { kind: "organization", from: "plans" } }) } : null;
  const badge = offerTrial ? w.badgeTrial : w.badgeSecure;
  return <View testID="paywall-room" style={[styles.safe, { backgroundColor: colors[room] }]}>
  {/* The last plan's colour, laid over the new one and faded away. */}
  {animate ? <Animated.View key={`${moves.before}-${moves.now}`} entering={fadeAway} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors[PLAN_ROOM[moves.before].room] }]}/> : null}
  <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
    <StatusBar style={isDark ? "light" : "dark"} />
    {/* The rooms are always pale, so the status bar is always dark, in setup and in night mode. */}
    <Stack.Screen options={{ headerShown: false, title: w.screenTitle, statusBarStyle: "dark" }} />
    <View style={[styles.frame, { width: frameWidth }]}>
      <View style={styles.header}>
        {onTimeline
          ? <Pressable accessibilityRole="button" accessibilityLabel={w.backToChoice} onPress={() => setStep({ name: "choose" })} style={[styles.close, pill]}><Feather name="arrow-left" size={22} color={colors.textPrimary}/></Pressable>
          // The X is there from the start in every context, setup included.
          : <Pressable accessibilityRole="button" accessibilityLabel={w.close} onPress={() => void closePlans()} style={[styles.close, pill]}><Feather name="x" size={22} color={colors.textPrimary}/></Pressable>}
        {step.name === "choose" ? <Pressable accessibilityRole="button" accessibilityLabel={w.viewCurrent} onPress={() => setSheet("current")} style={[styles.current, pill]}><Text variant="label">{w.yourPlan}</Text></Pressable> : null}
      </View>
      {step.name === "timeline" && offer ? <TrialTimeline selection={{ plan: selected, interval }} offer={offer} now={step.now} tileSize={tileSize} busy={starting} error={startError} onStart={() => void buy()} onTerms={openTerms} onPrivacy={openPrivacy}/>
        : step.name === "started" ? <TrialStarted selection={{ plan: selected, interval }} price={offer?.price ?? null} endsAt={step.endsAt} tileSize={tileSize} onDone={() => { if (setup) void closePlans(); else router.navigate("/"); }}/>
        : <>
      <View style={styles.scroll}>
      <ScrollView testID="paywall-details-scroll" style={styles.scroll} contentContainerStyle={[styles.body, pinPrices && styles.bodyUnderFade]} scrollEnabled nestedScrollEnabled showsVerticalScrollIndicator>
        <PlanCardCarousel selected={selected} onSelect={choosePlan} width={frameWidth} tileSize={tileSize} swipeHint={context === "onboarding" && !hintDone} onHint={setHintFor}/>
        <View testID="paywall-page" style={styles.page} {...slide}>
        <Pressable accessibilityRole="button" onPress={() => choosePlan(selected === "business" ? PERSONAL_PLANS[0] : "business")} style={styles.other}><Text variant="caption" style={[styles.otherText, { color: colors[ink] }]}>{selected === "business" ? w.toPersonal : w.toBusiness}</Text></Pressable>
        {offerTrial ? <Text variant="caption" color="textSecondary" style={styles.center}>{w.tryFreeFor(offer.trialDays ?? 0)}</Text> : null}
        {growth && (context === "onboarding" || context === "marketing") && resolveSelection({ explicit: growth.selection, marketing: null, answers: growth.answers }).plan === selected ? <View style={styles.pitch}><Text variant="bodyStrong">{presentation?.variant === "value" ? w.nextStepValue : w.nextStep}</Text><Text color="textSecondary">{resolveSelection({ explicit: growth.selection, marketing: null, answers: growth.answers }).reason}</Text></View> : null}
        {policyNotice ? <Text accessibilityLiveRegion="polite" style={styles.center}>{policyNotice}</Text> : null}
        <Animated.View key={selected} entering={slideIn}><PlanIncludes plan={selected}/></Animated.View>
        </View>
        {pinPrices ? null : <View style={styles.scrolled}>{choices}{links}</View>}
      </ScrollView>
      {pinPrices ? <Animated.View key={room} entering={blend(true)} exiting={blend(false)} pointerEvents="none" style={StyleSheet.absoluteFill}><PageFade color={colors[room]}/></Animated.View> : null}
      </View>
      <View testID="paywall-action-bar" style={styles.footer}>
        {pinPrices ? choices : null}
        {wrongSpace ? <>
          <Text variant="caption" testID="paywall-space-note" accessibilityLiveRegion="polite" style={styles.center}>{spaceNote}</Text>
          {spaceAction ? <PressableScale accessibilityRole="button" accessibilityLabel={spaceAction.label} onPress={spaceAction.go} style={() => styles.cta}><Text variant="bodyStrong" color="onSolid" style={styles.center}>{spaceAction.label}</Text></PressableScale> : null}
        </> : canBuy ? <><PressableScale accessibilityRole="button" accessibilityLabel={cta} accessibilityState={{ disabled: !offer }} disabled={!offer} onPress={() => { setStartError(null); setNotice(null); if (offerTrial) { setStep({ name: "timeline", now: Date.now() }); } else setSheet("selection"); }} style={() => [styles.cta, !offer && styles.ctaOff]}><Text variant="bodyStrong" color="onSolid">{cta}</Text></PressableScale>
        <View style={styles.badge}><Feather name="check-circle" size={13} color={colors.textPrimary}/><Text variant="caption" style={styles.badgeText}>{badge}</Text></View></> : null}
        <Text variant="caption" color="textSecondary" style={[styles.center, styles.fine]}>{terms}</Text>
        {!canBuy && canRetryStore() ? <Button label={words.common.tryAgain} variant="secondary" fullWidth loading={asking} onPress={() => void askStore()}/> : null}
        {context === "onboarding" || data?.plan === "free" ? <Pressable accessibilityRole="button" accessibilityLabel={words.free.continue} onPress={() => void closePlans()} style={styles.free}><Text variant="caption" color="textMuted">{words.free.continue}</Text></Pressable> : null}
        {pinPrices ? links : null}
        {sheet === null ? heldNote : null}
        {notice ? <Text variant="caption" color={notice.bad ? "danger" : "textPrimary"} accessibilityRole="alert" style={styles.center}>{notice.text}</Text> : null}
      </View>
      {/* At the page's right edge, halfway down, so it never covers the pictures. */}
      {hintFor && !hintDone ? <View testID="paywall-swipe-hint" pointerEvents="none" style={styles.hint}><HandHint gesture="swipe" label={words.carousel.swipeHint(hintFor)} onDark={false} style={styles.hintHand}/></View> : null}
        </>}
    </View>
    <DynamicSheet visible={sheet !== null} onClose={() => setSheet(null)} expandable={sheet === "current"} contentStyle={styles.sheetContent}>
        {sheet === "current" ? <>
          <Text variant="heading" accessibilityRole="header">{w.currentTitle}</Text><Text color="textSecondary">{active?.name ? w.spaceLine(active.name) : w.thisSpace}</Text>
          {data ? <><Text variant="title">{planLabel(data.plan)}{data.onTrial && !data.granted ? w.trialSuffix : ""}</Text>{data.onTrial && data.trialEndsAt ? <Text variant="caption">{w.trialEnds(formatFullDateTime(data.trialEndsAt))}</Text> : null}{heldNote}<Text variant="caption" color="textSecondary">{w.recordsStay}</Text>{data.granted ? <Text variant="caption">{w.granted({ earned: data.granted.earned, plan: planLabel(data.granted.plan), until: data.granted.endsAt ? formatFullDateTime(data.granted.endsAt) : null, paidSeparate: data.storedPlan !== "free" })}</Text> : null}{error ? <Text color="attention">{w.refreshFailed}</Text> : null}</> : error ? <Text color="attention" accessibilityRole="alert">{error}</Text> : <ActivityIndicator accessibilityLabel={w.loadingPlan} color={colors.brandAmber}/>}
          {data ? <CurrentPlanDetails stored={data.plan} credits={data.credits}/> : null}
          <Button label={refreshing ? w.refreshing : !data && error ? words.common.tryAgain : w.refresh} variant="secondary" loading={refreshing} onPress={refresh}/>
          {canManage ? <Button label={w.manage} variant="ghost" onPress={() => void manage()}/> : onAndroid && data && data.storedPlan !== "free" ? <Text variant="caption" color="textSecondary">{w.manageOnIphone}</Text> : null}
        </> : sheet === "billing" ? <>
          <Text variant="heading" accessibilityRole="header">{words.billingTitle}</Text>
          <Text variant="title">{w.oneLedgerPlan(plan.name)}</Text>
          {canBuy ? <View style={styles.summary}><Text>{period.label}</Text><Text variant="bodyStrong" tabular>{shownPrice(interval) ? w.perSlash(shownPrice(interval)!, period.unit) : w.notAvailable}</Text></View> : null}
          {disclosure ? disclosure.details.map(line => <Text key={line} variant="caption" color="textSecondary">{line}</Text>) : <Text variant="caption" color="textSecondary">{canBuy ? w.notInStore : words.billingNoStore}</Text>}
          {canBuy && canManage ? <Button label={w.manage} variant="secondary" onPress={() => void manage()}/> : null}
        </> : sheet === "space" ? <>
          <Text variant="heading" accessibilityRole="header">{w.space.choose}</Text><Text color="textSecondary">{spaceNote}</Text>
          {fitting.map(s => <Button key={s.id} label={s.name} variant="secondary" fullWidth onPress={() => { setActive(s.id); setSheet(null); }}/>)}
        </> : <>
          <Text variant="heading" accessibilityRole="header">{w.selection}</Text><Text variant="title">{w.oneLedgerPlan(plan.name)}</Text>
          <View style={styles.summary}><Text>{period.label}</Text><Text variant="bodyStrong" tabular>{offer ? w.perSlash(offer.price, period.unit) : w.notAvailable}</Text></View>
          {disclosure?.details.map(line => <Text key={line} variant="caption" color="textSecondary">{line}</Text>)}
          {startError ? <Text variant="caption" color="danger" accessibilityRole="alert">{startError}</Text> : null}
          <Button label={starting ? w.subscribing : w.subscribe(plan.name)} fullWidth loading={starting} disabled={!offer} onPress={() => void buy()} />
        </>}
        <Button label={w.backToPlans} variant="ghost" fullWidth onPress={() => setSheet(null)}/>
    </DynamicSheet>
  </SafeAreaView>
  </View>;
}

/** Starts fully shown and fades out: the old room colour giving way to the new one. */
const fadeAway = (_values: EntryAnimationsValues): LayoutAnimation => {
  "worklet";
  return { initialValues: { opacity: 1 }, animations: { opacity: withTiming(0, { duration: SWITCH, easing: SOFT }) } };
};

/** Outlines of the price cards and their radios: 3:1 or more on the white card and on every plan room. */
const OUTLINE = 0.7;

const useStyles = makeStyles(c => StyleSheet.create({
  safe: { flex: 1 }, frame: { flex: 1, alignSelf: "center", maxWidth: "100%" },
  header: { paddingHorizontal: 20, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  current: { minHeight: 44, paddingHorizontal: 16, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 }, body: { paddingTop: 4, paddingBottom: 12, gap: 6, flexGrow: 1 },
  page: { gap: 6 },
  hint: { ...StyleSheet.absoluteFill, alignItems: "flex-end", justifyContent: "center", zIndex: 2 },
  hintHand: { position: "relative", alignItems: "flex-end", marginRight: 12 },
  pitch: { paddingHorizontal: 20, gap: 2 },
  other: { alignSelf: "center", justifyContent: "center", minHeight: 44, paddingHorizontal: 12 },
  otherText: { fontFamily: fonts.semibold, textDecorationLine: "underline" },
  scrolled: { paddingHorizontal: 20, paddingTop: 8, gap: 8 },
  prices: { flexDirection: "row", gap: 8, paddingTop: 6 }, pricesStacked: { flexDirection: "column", gap: 14 },
  price: { flex: 1, minHeight: 92, paddingVertical: 12, paddingHorizontal: 8, gap: 4, justifyContent: "space-between", borderRadius: 22, borderWidth: 2, borderColor: withAlpha(c.textMuted, OUTLINE), backgroundColor: c.surface },
  priceShort: { minHeight: 0, paddingVertical: 8, borderRadius: 18 },
  // Large text gets one choice per row, so no amount is squeezed.
  priceWide: { flex: 0 },
  priceHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: withAlpha(c.textMuted, OUTLINE), alignItems: "center", justifyContent: "center" },
  amount: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.5 },
  unit: { fontSize: 11 },
  recommended: { position: "absolute", top: -10, alignSelf: "center", paddingHorizontal: 10, paddingVertical: 2, borderRadius: 10 },
  recommendedText: { fontFamily: fonts.semibold },
  bodyUnderFade: { paddingBottom: PAGE_FADE },
  footer: { flexShrink: 0, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4, gap: 6 },
  badge: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 2 },
  badgeText: { fontFamily: fonts.semibold, flexShrink: 1 },
  fine: { fontSize: 11, lineHeight: 15 },
  free: { alignSelf: "center", justifyContent: "center", minHeight: 44, paddingHorizontal: 12 },
  cta: { minHeight: 52, borderRadius: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, backgroundColor: c.heroStart },
  ctaOff: { opacity: 0.4 },
  center: { textAlign: "center" },
  held: { gap: 6 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 2 },
  link: { minHeight: 44, minWidth: 44, paddingHorizontal: 3, alignItems: "center", justifyContent: "center" },
  sheetContent: { paddingHorizontal: 24, gap: 16 }, summary: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 },
}));

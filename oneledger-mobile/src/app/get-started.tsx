import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { loadPendingSignup } from "@/features/auth/pending-signup";
import { Button, Card, Screen, Text } from "@/components/ds";
import { parseHandoff } from "@/features/growth/attribution";
import { draftStep, emptyDraft, loadDraft, saveDraft, updateDraft, type Draft } from "@/features/growth/draft";
import { INTENT_OPTIONS, STEPS, canLeave, nextStep, optionsFor, previousStep, type Answers, type StepDef, type StepId } from "@/features/growth/flow";
import { PREVIEW_POINTS } from "@/features/growth/preview";
import { resolveSelection } from "@/features/growth/recommendation";
import { trackGrowth } from "@/features/growth/analytics";
import { connectPreaccountTelemetry } from "@/features/growth/preaccount-events";
import { loadGrowthConfiguration } from "@/features/growth/configuration";
import { OptionRow, Segmented } from "@/features/onboarding/OptionRow";
import { INTERVALS, PLANS, formatRwf, offeredIntervals, priceRwf, type Interval, type PlanId } from "@/features/plan/catalog";
import { plansVisible } from "@/features/plan/visibility";
import { makeStyles } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

// The guided questions before an account exists (behind config.growthOnboarding). Answers are
// kept on this phone only, as ids, until the account is made and confirmed. Nothing here
// creates records, takes payment or grants a plan: the summary shows list prices only.
const CTX = { signedIn: false } as const;
const stamp = () => Date.now();
const configurationProps = (id?: string) => id ? { configuration: `cfg_${id.replaceAll("-", "")}` } : {};
const PLAN_NAME: Record<PlanId, string> = { personal: "Personal", vip: "VIP", business: "Business" };

export default function GetStarted() {
  const styles = useStyles();
  const params = useLocalSearchParams<Record<string, string>>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState<StepId>("intent");
  const started = useRef(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([loadDraft(), loadPendingSignup(), loadGrowthConfiguration()]).then(([saved, pendingEmail, configuration]) => {
      if (!active) return;
      const now = stamp();
      const query = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === "string") as [string, string][]).toString();
      const handoff = parseHandoff(query, "app_link");
      const starting = saved ?? {...emptyDraft(now), questionOrder:configuration?.order, configurationId:configuration?.id};
      const next = updateDraft(starting, { attribution: handoff.attribution, selection: saved?.selectionSource === "explicit" ? undefined : handoff.selection ?? undefined, selectionSource: saved?.selectionSource === "explicit" ? "explicit" : handoff.selection ? "marketing" : saved?.selectionSource }, now);
      if (saved?.step) {
        const at = draftStep(next, false);
        if (at === "account" || at === "verify") {
          router.replace(pendingEmail ? { pathname: "/verify-email", params: { email: pendingEmail } } : "/sign-up");
          return;
        }
        setStep(at === "welcome" || at === "value" ? "intent" : at);
        trackGrowth("onboarding_resumed", { step: at }, `resume-${now}`);
      }
      setDraft(next);
      if (!started.current) { started.current = true; trackGrowth("onboarding_started", {}, `start-${now}`); }
    });
    return () => { active = false; };
    // The route params are read once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const answers: Answers = useMemo(() => draft?.answers ?? {}, [draft?.answers]);
  const consent = draft?.analyticsConsent;
  const configurationId = draft?.configurationId;
  useEffect(() => {
    if (consent === undefined) return;
    const stop = connectPreaccountTelemetry(consent);
    if (consent) trackGrowth("onboarding_started", configurationProps(configurationId), `consented-start-${Date.now()}`);
    return stop;
  }, [consent, configurationId]);
  const def = STEPS.find((s) => s.id === step)!;
  const resolved = useMemo(() => resolveSelection({ explicit: draft?.selectionSource !== "marketing" ? draft?.selection ?? null : null, marketing: draft?.selectionSource === "marketing" ? draft.selection : null, answers }), [draft?.selection, draft?.selectionSource, answers]);

  function commit(patch: Parameters<typeof updateDraft>[1]) {
    const next = updateDraft(draft ?? emptyDraft(stamp()), patch, stamp());
    setDraft(next);
    void saveDraft(next).catch(() => setProblem("Your progress could not be saved on this phone. Try again before continuing."));
  }
  function go(to: StepId | null) {
    if (!to) return;
    setStep(to);
    commit({ step: to });
    trackGrowth("onboarding_step_viewed", { step: to, ...configurationProps(configurationId) }, `view-${to}-${stamp()}`);
  }
  async function leave() {
    if (saving) return;
    setProblem(null);
    if (def.id === "summary") {
      trackGrowth("onboarding_step_completed", { step: def.id, plan: resolved.plan, interval: resolved.interval, source: resolved.source }, `done-${def.id}-${stamp()}`);
      trackGrowth("registration_started", {}, `registration-start-${stamp()}`);
      // The choice is kept; the account comes next. Nothing is charged or granted.
      const next = updateDraft(draft ?? emptyDraft(stamp()), { step: "account", selection: { plan: resolved.plan, interval: resolved.interval }, selectionSource: resolved.source }, stamp());
      setSaving(true);
      try { await saveDraft(next); setDraft(next); router.push("/sign-up"); }
      catch { setProblem("Your choices could not be saved. Try again."); }
      finally { setSaving(false); }
      return;
    }
    trackGrowth(def.kind === "multi" && !hasAnswer ? "onboarding_step_skipped" : "onboarding_step_completed", { step: def.id, ...configurationProps(configurationId) }, `done-${def.id}-${stamp()}`);
    go(nextStep(def.id, answers, CTX, draft?.questionOrder));
  }
  const back = def.id === "intent" ? null : previousStep(def.id, answers, CTX, draft?.questionOrder);
  const hasAnswer = def.answer ? !!answers[def.answer] && (answers[def.answer] as unknown[]).length !== 0 : true;

  function toggle(def: StepDef, id: string) {
    if (!def.answer) return;
    if (def.kind === "single") return commit({ answers: { [def.answer]: id } as Answers });
    const current = (answers[def.answer] as string[] | undefined) ?? [];
    commit({ answers: { [def.answer]: current.includes(id) ? current.filter((v) => v !== id) : [...current, id] } as Answers });
  }

  return (
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <Text variant="title" accessibilityRole="header" style={styles.heading}>{def.title}</Text>
      {def.id === "intent" ? <View style={styles.options}>
        <OptionRow multiple label="Help improve onboarding by sharing product usage" selected={draft?.analyticsConsent === true} onPress={() => commit({ analyticsConsent: !draft?.analyticsConsent })} />
        <Text variant="caption" color="textMuted">Optional and off by default. No financial records or credentials are collected. Change this later in Settings.</Text>
      </View> : null}

      {def.kind === "single" || def.kind === "multi" ? (
        <View style={styles.options} accessibilityRole={def.kind === "single" ? "radiogroup" : undefined}>
          {def.kind === "multi" ? <Text color="textSecondary">Choose any that apply. You can skip this.</Text> : null}
          {optionsFor(def, answers.intent).map((o) => {
            const value = def.answer ? answers[def.answer] : undefined;
            const selected = Array.isArray(value) ? value.includes(o.id) : value === o.id;
            return <OptionRow multiple={def.kind === "multi"} key={o.id} label={o.label} selected={selected} onPress={() => toggle(def, o.id)} />;
          })}
        </View>
      ) : null}

      {def.id === "preview" ? (
        <Card>
          {(PREVIEW_POINTS[answers.intent ?? "personal_finances"]).map((p) => <Text key={p}>• {p}</Text>)}
          <Text variant="caption" color="textMuted">An illustration of what OneLedger offers. It uses none of your data.</Text>
        </Card>
      ) : null}

      {def.id === "summary" ? (
        <View style={styles.options}>
          <Card>
            <Text variant="label" color="textSecondary">You said</Text>
            <Text>{INTENT_OPTIONS.find((o) => o.id === answers.intent)?.label ?? "—"}</Text>
          </Card>
          {plansVisible() ? <Card>
            <Text variant="label" color="textSecondary">Suggested plan</Text>
            <Text variant="bodyStrong">{PLAN_NAME[resolved.plan]}</Text>
            <Text color="textSecondary">{resolved.reason}</Text>
            {resolved.alternative ? <Text variant="caption" color="textMuted">Based on your answers we would suggest {PLAN_NAME[resolved.alternative.plan]}: {resolved.alternative.reason}</Text> : null}
          </Card> : null}
          <Text variant="caption" color="textSecondary">You can use Back to change your goals and account choices.</Text>
          <OptionRow multiple label="Share product usage to help improve onboarding" selected={draft?.analyticsConsent === true} onPress={() => commit({ analyticsConsent: !draft?.analyticsConsent })} />
          <Text variant="caption" color="textMuted">Optional. No financial records, amounts or credentials are included.</Text>
          {plansVisible() ? <>
          <Text variant="label" color="textSecondary">Plan</Text>
          {PLANS.map((p) => <OptionRow key={p.id} label={p.name} selected={resolved.plan === p.id} onPress={() => { trackGrowth(p.id === resolved.plan ? "recommended_plan_selected" : "alternative_plan_selected", { plan: p.id }, `plan-${p.id}-${stamp()}`); commit({ selection: { plan: p.id, interval: resolved.interval }, selectionSource: "explicit" }); }} />)}
          <Segmented
            label="Billing interval"
            value={resolved.interval}
            options={offeredIntervals(resolved.plan).map((i) => ({ value: i, label: INTERVALS[i].label }))}
            onChange={(i: Interval) => commit({ selection: { plan: resolved.plan, interval: i }, selectionSource: "explicit" })}
          />
          <Text accessibilityLiveRegion="polite">{formatRwf(priceRwf(resolved.plan, resolved.interval) ?? 0)} per {INTERVALS[resolved.interval].unit}</Text>
          <Text variant="caption" color="textMuted">List prices. Checkout isn&apos;t available yet: nothing is charged and no plan is started.</Text>
          </> : null}
        </View>
      ) : null}

      {problem ? <Text accessibilityRole="alert" color="attention">{problem}</Text> : null}
      <View style={styles.grow} />
      <Button label={def.id === "summary" ? "Create my account" : def.kind === "multi" && !hasAnswer ? "Skip" : "Continue"} fullWidth loading={saving} disabled={!canLeave(def, answers) || !draft} onPress={() => void leave()} />
      {back ? <Button label="Back" variant="ghost" fullWidth onPress={() => go(back)} /> : <Button label="Back" variant="ghost" fullWidth onPress={() => router.back()} />}
    </Screen>
  );
}

const useStyles = makeStyles(() => StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space[6], paddingBottom: space[4], gap: space[3] },
  heading: { marginTop: space[4], fontSize: 28, lineHeight: 34 },
  options: { gap: space[2] },
  grow: { flexGrow: 1 },
}));

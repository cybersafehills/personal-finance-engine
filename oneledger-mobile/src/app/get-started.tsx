import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, Card, Screen, Text } from "@/components/ds";
import { parseHandoff } from "@/features/growth/attribution";
import { draftStep, emptyDraft, loadDraft, saveDraft, updateDraft, type Draft } from "@/features/growth/draft";
import { INTENT_OPTIONS, STEPS, canLeave, nextStep, optionsFor, previousStep, type Answers, type StepDef, type StepId } from "@/features/growth/flow";
import { PREVIEW_POINTS } from "@/features/growth/preview";
import { resolveSelection } from "@/features/growth/recommendation";
import { trackGrowth } from "@/features/growth/analytics";
import { OptionRow, Segmented } from "@/features/onboarding/OptionRow";
import { INTERVALS, PLANS, formatRwf, offeredIntervals, priceRwf, type Interval, type PlanId } from "@/features/plan/catalog";
import { makeStyles } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

// The guided questions before an account exists (behind config.growthOnboarding). Answers are
// kept on this phone only, as ids, until the account is made and confirmed. Nothing here
// creates records, takes payment or grants a plan: the summary shows list prices only.
const CTX = { signedIn: false } as const;
const stamp = () => Date.now();
const PLAN_NAME: Record<PlanId, string> = { personal: "Personal", vip: "VIP", business: "Business" };

export default function GetStarted() {
  const styles = useStyles();
  const params = useLocalSearchParams<Record<string, string>>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [step, setStep] = useState<StepId>("intent");
  const started = useRef(false);

  useEffect(() => {
    let active = true;
    void loadDraft().then((saved) => {
      if (!active) return;
      const now = stamp();
      const query = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === "string") as [string, string][]).toString();
      const handoff = parseHandoff(query, "app_link");
      const next = updateDraft(saved ?? emptyDraft(now), { attribution: handoff.attribution, selection: handoff.selection ?? undefined }, now);
      if (saved?.step) {
        const at = draftStep(next, false);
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
  const def = STEPS.find((s) => s.id === step)!;
  const resolved = useMemo(() => resolveSelection({ explicit: draft?.selection ?? null, marketing: null, answers }), [draft?.selection, answers]);

  function commit(patch: Parameters<typeof updateDraft>[1]) {
    const next = updateDraft(draft ?? emptyDraft(stamp()), patch, stamp());
    setDraft(next);
    void saveDraft(next);
  }
  function go(to: StepId | null) {
    if (!to) return;
    setStep(to);
    commit({ step: to });
    trackGrowth("onboarding_step_viewed", { step: to }, `view-${to}-${stamp()}`);
  }
  function leave() {
    if (def.id === "summary") {
      trackGrowth("onboarding_step_completed", { step: def.id, plan: resolved.plan, interval: resolved.interval, source: resolved.source }, `done-${def.id}-${stamp()}`);
      // The choice is kept; the account comes next. Nothing is charged or granted.
      commit({ step: "account", selection: { plan: resolved.plan, interval: resolved.interval } });
      router.push("/sign-up");
      return;
    }
    trackGrowth("onboarding_step_completed", { step: def.id }, `done-${def.id}-${stamp()}`);
    go(nextStep(def.id, answers, CTX));
  }
  const back = previousStep(def.id, answers, CTX);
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

      {def.kind === "single" || def.kind === "multi" ? (
        <View style={styles.options} accessibilityRole={def.kind === "single" ? "radiogroup" : undefined}>
          {def.kind === "multi" ? <Text color="textSecondary">Choose any that apply. You can skip this.</Text> : null}
          {optionsFor(def, answers.intent).map((o) => {
            const value = def.answer ? answers[def.answer] : undefined;
            const selected = Array.isArray(value) ? value.includes(o.id) : value === o.id;
            return <OptionRow key={o.id} label={o.label} selected={selected} onPress={() => toggle(def, o.id)} />;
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
          <Card>
            <Text variant="label" color="textSecondary">Suggested plan</Text>
            <Text variant="bodyStrong">{PLAN_NAME[resolved.plan]}</Text>
            <Text color="textSecondary">{resolved.reason}</Text>
            {resolved.alternative ? <Text variant="caption" color="textMuted">Based on your answers we would suggest {PLAN_NAME[resolved.alternative.plan]}: {resolved.alternative.reason}</Text> : null}
          </Card>
          <Text variant="label" color="textSecondary">Plan</Text>
          {PLANS.map((p) => <OptionRow key={p.id} label={p.name} selected={resolved.plan === p.id} onPress={() => { trackGrowth(p.id === resolved.plan ? "recommended_plan_selected" : "alternative_plan_selected", { plan: p.id }, `plan-${p.id}-${stamp()}`); commit({ selection: { plan: p.id, interval: resolved.interval } }); }} />)}
          <Segmented
            label="Billing interval"
            value={resolved.interval}
            options={offeredIntervals(resolved.plan).map((i) => ({ value: i, label: INTERVALS[i].label }))}
            onChange={(i: Interval) => commit({ selection: { plan: resolved.plan, interval: i } })}
          />
          <Text accessibilityLiveRegion="polite">{formatRwf(priceRwf(resolved.plan, resolved.interval) ?? 0)} per {INTERVALS[resolved.interval].unit}</Text>
          <Text variant="caption" color="textMuted">List prices. Checkout isn&apos;t available yet: nothing is charged and no plan is started.</Text>
        </View>
      ) : null}

      <View style={styles.grow} />
      <Button label={def.id === "summary" ? "Create my account" : def.kind === "multi" && !hasAnswer ? "Skip" : "Continue"} fullWidth disabled={!canLeave(def, answers) || !draft} onPress={leave} />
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

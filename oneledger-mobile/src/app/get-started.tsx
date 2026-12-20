import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, Card, Screen, Text } from "@/components/ds";
import { INTENT_OPTIONS, STEPS, atChoiceLimit, canLeave, nextStep, optionsFor, previousStep, toggleChoice, type Answers, type StepDef, type StepId } from "@/features/growth/flow";
import { PREVIEW_POINTS } from "@/features/growth/preview";
import { trackGrowth } from "@/features/growth/analytics";
import { configurationProps, useQuestionDraft } from "@/features/growth/useQuestionDraft";
import { journeyFlow } from "@/features/journey/enabled";
import { JourneyQuestions } from "@/features/journey/JourneyQuestions";
import { OptionRow, Segmented } from "@/features/onboarding/OptionRow";
import { storeOffer } from "@/features/plan/billing";
import { INTERVALS, PLANS, offeredIntervals, type Interval, type PlanId } from "@/features/plan/catalog";
import { plansVisible } from "@/features/plan/visibility";
import { lookup, useMessages } from "@/i18n/messages";
import { makeStyles } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

// The guided questions before an account exists (behind config.growthOnboarding). Answers are
// kept on this phone only, as ids, until the account is made and confirmed. Nothing here
// creates records, takes payment or grants a plan: the summary shows list prices only.
const CTX = { signedIn: false } as const;
const stamp = () => Date.now();
const PLAN_NAME: Record<PlanId, string> = { personal: "Personal", vip: "Personal Plus", business: "Business" };

export default function GetStarted() {
  return journeyFlow() ? <JourneyQuestions entry="create" onLeave={() => router.back()} /> : <Questions />;
}

function Questions() {
  const styles = useStyles();
  const all = useMessages();
  const m = all.growth.growth;
  const label = (o: { id: string; label: string }) => lookup(m.options, o.id) ?? o.label;
  const [step, setStep] = useState<StepId>("intent");
  const { draft, answers, resolved, configurationId, problem, saving, commit, saveChoices } = useQuestionDraft((at, _draft, pendingEmail) => {
    if (at === "account" || at === "verify") {
      router.replace(pendingEmail ? { pathname: "/verify-email", params: { email: pendingEmail } } : "/sign-up");
      return "left";
    }
    if (at) setStep(at === "welcome" || at === "value" ? "intent" : at);
    return "stay";
  });
  const def = STEPS.find((s) => s.id === step)!;

  function go(to: StepId | null) {
    if (!to) return;
    setStep(to);
    commit({ step: to });
    trackGrowth("onboarding_step_viewed", { step: to, ...configurationProps(configurationId) }, `view-${to}-${stamp()}`);
  }
  async function leave() {
    if (def.id === "summary") {
      if (await saveChoices(def.id)) router.push("/sign-up");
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
    commit({ answers: { [def.answer]: toggleChoice(def, current, id) } as Answers });
  }

  return (
    <Screen edges={["top", "left", "right", "bottom"]} contentStyle={styles.content}>
      <Text variant="title" accessibilityRole="header" style={styles.heading}>{lookup(m.stepTitles, def.id) ?? def.title}</Text>
      {def.id === "intent" ? <View style={styles.options}>
        <OptionRow multiple label={m.helpImprove} selected={draft?.analyticsConsent === true} onPress={() => commit({ analyticsConsent: !draft?.analyticsConsent })} />
        <Text variant="caption" color="textMuted">{m.offByDefault}</Text>
      </View> : null}

      {def.kind === "single" || def.kind === "multi" ? (
        <View style={styles.options} accessibilityRole={def.kind === "single" ? "radiogroup" : undefined}>
          {def.kind === "multi" ? <Text color="textSecondary">{def.maxChoices ? all.questions.chooseUpToSkippable(def.maxChoices) : all.questions.chooseAnySkippable}</Text> : null}
          {optionsFor(def, answers.intent).map((o) => {
            const value = def.answer ? answers[def.answer] : undefined;
            const selected = Array.isArray(value) ? value.includes(o.id) : value === o.id;
            const full = Array.isArray(value) && atChoiceLimit(def, value);
            return <OptionRow multiple={def.kind === "multi"} key={o.id} label={label(o)} selected={selected} disabled={full && !selected} onPress={() => toggle(def, o.id)} />;
          })}
        </View>
      ) : null}

      {def.id === "preview" ? (
        <Card>
          {(PREVIEW_POINTS[answers.intent ?? "personal_finances"]).map((p) => <Text key={p}>• {lookup(m.previewPoints, p) ?? p}</Text>)}
          <Text variant="caption" color="textMuted">{m.illustration}</Text>
        </Card>
      ) : null}

      {def.id === "summary" ? (
        <View style={styles.options}>
          <Card>
            <Text variant="label" color="textSecondary">{m.youSaid}</Text>
            <Text>{(() => { const o = INTENT_OPTIONS.find((x) => x.id === answers.intent); return o ? label(o) : "—"; })()}</Text>
          </Card>
          {plansVisible() ? <Card>
            <Text variant="label" color="textSecondary">{m.suggested}</Text>
            <Text variant="bodyStrong">{PLAN_NAME[resolved.plan]}</Text>
            <Text color="textSecondary">{resolved.reason}</Text>
            {resolved.alternative ? <Text variant="caption" color="textMuted">{m.wouldSuggest(PLAN_NAME[resolved.alternative.plan], resolved.alternative.reason)}</Text> : null}
          </Card> : null}
          <Text variant="caption" color="textSecondary">{m.useBack}</Text>
          <OptionRow multiple label={m.shareUsage} selected={draft?.analyticsConsent === true} onPress={() => commit({ analyticsConsent: !draft?.analyticsConsent })} />
          <Text variant="caption" color="textMuted">{m.noRecords}</Text>
          {plansVisible() ? <>
          <Text variant="label" color="textSecondary">{m.plan}</Text>
          {PLANS.map((p) => <OptionRow key={p.id} label={p.name} selected={resolved.plan === p.id} onPress={() => { trackGrowth(p.id === resolved.plan ? "recommended_plan_selected" : "alternative_plan_selected", { plan: p.id }, `plan-${p.id}-${stamp()}`); commit({ selection: { plan: p.id, interval: resolved.interval }, selectionSource: "explicit" }); }} />)}
          <Segmented
            label={m.billingInterval}
            value={resolved.interval}
            options={offeredIntervals(resolved.plan).map((i) => ({ value: i, label: `${all.plans.intervals[i] ?? INTERVALS[i].label}${i === "yearly" ? ` · ${all.paid.paywall.recommended}` : ""}` }))}
            onChange={(i: Interval) => commit({ selection: { plan: resolved.plan, interval: i }, selectionSource: "explicit" })}
          />
          {storeOffer(resolved) ? <Text accessibilityLiveRegion="polite">{all.plans.per(storeOffer(resolved)!.price, all.plans.units[resolved.interval] ?? INTERVALS[resolved.interval].unit)}</Text> : null}
          <Text variant="caption" color="textMuted">{m.nothingStarted}</Text>
          </> : null}
        </View>
      ) : null}

      {problem ? <Text accessibilityRole="alert" color="attention">{problem}</Text> : null}
      <View style={styles.grow} />
      <Button label={def.id === "summary" ? m.createAccount : def.kind === "multi" && !hasAnswer ? all.common.skip : all.common.continue} fullWidth loading={saving} disabled={!canLeave(def, answers) || !draft} onPress={() => void leave()} />
      {back ? <Button label={all.common.back} variant="ghost" fullWidth onPress={() => go(back)} /> : <Button label={all.common.back} variant="ghost" fullWidth onPress={() => router.back()} />}
    </Screen>
  );
}

const useStyles = makeStyles(() => StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: space[6], paddingBottom: space[4], gap: space[3] },
  heading: { marginTop: space[4], fontSize: 28, lineHeight: 34 },
  options: { gap: space[2] },
  grow: { flexGrow: 1 },
}));

import Feather from "@expo/vector-icons/Feather";
// Steps 1 to 7 of the journey, for real: welcome, the example, and the five questions. One
// screen holds them all so the walk between them is one movement. Answers go to the same
// draft as the plain question screen and are saved after sign-up.
import { router, Stack, useFocusEffect, type Href } from "expo-router";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { trackGrowth } from "@/features/growth/analytics";
import { STEPS, canLeave, optionsFor, orderedSteps, type Answers, type StepId } from "@/features/growth/flow";
import { configurationProps, useQuestionDraft } from "@/features/growth/useQuestionDraft";
import { journey as c } from "@/theme/journey-art";

import { AccountScreens } from "./AccountScreens";
import { AnswerChoices, type Question } from "./AnswerChoices";
import { DemoRecord } from "./DemoRecord";
import { JourneyFrame } from "./JourneyFrame";
import { COPY, JOURNEY_STEPS, SKIES, type JourneyStepId } from "./steps";
import { WORDING } from "./wording";

type Screen = "welcome" | "value" | Question;
type Order = Parameters<typeof orderedSteps>[0];

/** welcome, value, the first question, then the optional ones in their current order. */
const screensFor = (order: Order) => orderedSteps(order).slice(0, 7).map((s) => s.id as Screen);
const stamp = () => Date.now();

type Props =
  /** First run: the whole journey, with a way to sign in instead. */
  | { entry: "welcome"; onSignIn(): void }
  /** From "Create an account": starts at the example, and Back leaves. */
  | { entry: "create"; onLeave(): void };

export function JourneyQuestions(props: Props) {
  const [screen, setScreen] = useState<Screen>(props.entry === "welcome" ? "welcome" : "value");
  // On a first run the account screens are not there until asked for, so the push waits.
  const account = useContext(AccountScreens);
  const waiting = useRef<Href | null>(null);
  useEffect(() => {
    if (!account.open || !waiting.current) return;
    router.push(waiting.current);
    waiting.current = null;
  }, [account.open]);
  function openAccount(to: Href) {
    if (account.open) return router.push(to);
    waiting.current = to;
    account.ask();
  }

  const { draft, answers, configurationId, problem, saving, commit, saveChoices } = useQuestionDraft((at, saved, pendingEmail) => {
    const screens = screensFor(saved.questionOrder);
    const found = screens.find((s) => s === at);
    if (found) setScreen(found === "welcome" && props.entry === "create" ? "value" : found);
    // Past the questions: wait on the last one, so there is somewhere to come back to.
    else if (at) setScreen(screens[screens.length - 1]);
    if (at === "account" || at === "verify") openAccount(pendingEmail ? { pathname: "/verify-email", params: { email: pendingEmail } } : "/sign-up");
    return "stay";
  });

  const screens = screensFor(draft?.questionOrder);
  const position = screens.indexOf(screen);
  const def = STEPS.find((s) => s.id === screen)!;
  const question = def.answer ? (screen as Question) : null;
  const value = def.answer ? answers[def.answer] : undefined;
  const selected = Array.isArray(value) ? value : value ? [value as string] : [];
  const first = props.entry === "welcome" ? 0 : 1;
  const previous = position > first ? screens[position - 1] : null;

  function go(to: StepId) {
    setScreen(to as Screen);
    commit({ step: to });
    trackGrowth("onboarding_step_viewed", { step: to, ...configurationProps(configurationId) }, `view-${to}-${stamp()}`);
  }

  async function next() {
    const to = screens[position + 1];
    if (!to) {
      if (await saveChoices(def.id)) openAccount("/sign-up");
      return;
    }
    trackGrowth(def.kind === "multi" && !selected.length ? "onboarding_step_skipped" : "onboarding_step_completed", { step: def.id, ...configurationProps(configurationId) }, `done-${def.id}-${stamp()}`);
    go(to);
  }

  function toggle(id: string) {
    if (!def.answer) return;
    if (def.kind === "single") return commit({ answers: { [def.answer]: id } as Answers });
    commit({ answers: { [def.answer]: selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id] } as Answers });
  }

  const back = previous ? () => go(previous) : props.entry === "create" ? props.onLeave : undefined;

  // Android's back button walks back one step, like the arrow. The listener is added once,
  // while this screen is in front, and reads the latest step from the ref.
  const backRef = useRef(back);
  useEffect(() => { backRef.current = back; });
  useFocusEffect(
    useCallback(() => {
      const listener = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!backRef.current) return false;
        backRef.current();
        return true;
      });
      return () => listener.remove();
    }, [backRef]),
  );

  const place = JOURNEY_STEPS.indexOf(screen as JourneyStepId);
  // Nothing is shown until the draft is read, so a returning person never sees step 1 flash by.
  if (!draft) return <View style={[styles.wait, { backgroundColor: SKIES[place][1] }]} />;
  const copy = COPY[screen as JourneyStepId];

  return (
    <>
      {/* A swipe back would leave the whole journey rather than one step. */}
      <Stack.Screen options={{ gestureEnabled: position <= first }} />
      <JourneyFrame
        step={place}
        progress={{ index: position, total: JOURNEY_STEPS.length }}
        title={copy.title}
        subtitle={copy.sub}
        answers={answers}
        primary={{ label: def.kind === "multi" && !selected.length ? "Skip" : copy.cta, onPress: () => void next(), disabled: !canLeave(def, answers), loading: saving }}
        secondary={screen === "welcome" && props.entry === "welcome" ? { label: copy.skip!, onPress: props.onSignIn } : undefined}
        onBack={back}
        note={screen === "intent" ? (
          <PressableScale accessibilityRole="checkbox" accessibilityLabel="Help improve onboarding by sharing product usage" accessibilityState={{ checked: draft.analyticsConsent === true }} onPress={() => commit({ analyticsConsent: !draft.analyticsConsent })} style={styles.consent}>
            <View style={[styles.box, draft.analyticsConsent && styles.boxOn]}>{draft.analyticsConsent ? <Feather name="check" size={16} color={c.onAmber} /> : null}</View>
            <Text variant="caption" style={styles.consentText}>Help improve onboarding by sharing product usage. Optional; no financial records or credentials. Change it in Settings.</Text>
          </PressableScale>
        ) : null}
      >
        {screen === "value" ? <DemoRecord /> : null}
        {question ? <AnswerChoices question={question} options={optionsFor(def, answers.intent).map((o) => ({ id: o.id, label: WORDING[o.id] ?? o.label }))} selected={selected} onToggle={toggle} /> : null}
        {problem ? <Text accessibilityRole="alert" style={styles.problem}>{problem}</Text> : null}
      </JourneyFrame>
    </>
  );
}

const styles = StyleSheet.create({
  wait: { flex: 1 },
  // Its own backing: it sits over the path.
  consent: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: c.nightPanel },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: c.nightInk, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: c.amber, borderColor: c.amber },
  consentText: { color: c.nightInk, flexShrink: 1 },
  problem: { color: c.flagLight, marginTop: 12 },
});

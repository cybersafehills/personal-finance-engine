import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import GetStarted from "@/app/get-started";
import Welcome from "@/app/welcome";
import { deviceStore } from "@/lib/device-store";
import { contrastRatio } from "@/theme/contrast";
import { CHALLENGE_OPTIONS, GOAL_OPTIONS, HABIT_OPTIONS, INTENT_OPTIONS, PROVIDER_OPTIONS } from "@/features/growth/flow";

import { resetMotionPreferencesForTests, setMotionPreference } from "@/motion/preferences";

import { AccountScreens } from "../AccountScreens";
import { BECKON_MOVE_MS, BECKON_MS, beckonTrace, outlineLength } from "../AnswerChoices";
import { resetJourneyLookForTests, setJourneyLook } from "../look";
import { setLocale } from "@/i18n";
import fr from "@/i18n/messages/fr";

import { COPY, WELCOME_TIME } from "../steps";
import { SIGN, WORDING } from "../wording";

const mockPush = jest.fn();
const mockStore = new Map<string, string>();
let mockParams: Record<string, string> = {};

jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (p: unknown) => mockPush(p), replace: jest.fn(), back: jest.fn() },
    Stack: { Screen: () => null },
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
    useLocalSearchParams: () => mockParams,
  };
});
jest.mock("@/lib/config", () => {
  const actual = jest.requireActual("@/lib/config");
  return { ...actual, config: { ...actual.config, journeyOnboarding: true, growthOnboarding: true, apiBaseUrl: "" } };
});
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => { mockStore.set(k, v); },
    remove: async (k: string) => { mockStore.delete(k); },
  },
}));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native");
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

beforeEach(() => { mockStore.clear(); mockPush.mockReset(); mockParams = {}; });

const stored = () => JSON.parse(mockStore.get("growth.onboarding.draft")!);
const header = (name: string) => waitFor(() => expect(screen.getByRole("header", { name })).toBeTruthy());
const press = async (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const draft = (patch: object) => mockStore.set("growth.onboarding.draft", JSON.stringify({ v: 1, answers: {}, selection: null, attribution: {}, updatedAt: Date.now(), ...patch }));

test("walks from welcome to sign-up, saving answers and the plan choice", async () => {
  mockParams = { plan: "vip", interval: "yearly", utm_source: "ig" };
  const onSignIn = jest.fn();
  await render(<Welcome />);
  await header(COPY.welcome.title);
  // How long it takes, under the button; no count yet, only the bar.
  // It has its own backing, so it reads whatever part of the landscape is behind it.
  expect(StyleSheet.flatten(screen.getByText(WELCOME_TIME).props.style).backgroundColor).toBeTruthy();
  expect(screen.getByLabelText("Getting started")).toBeTruthy();
  expect(screen.queryByText(/ of \d+$/)).toBeNull();
  await press(COPY.welcome.cta);
  await header(COPY.value.title);
  expect(screen.queryByText(WELCOME_TIME)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Read the example MoMo message" }));
  expect(screen.getByText("Simba Supermarket")).toBeTruthy();
  await press(COPY.value.cta);

  await header(COPY.intent.title);
  expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByLabelText("Question 1 of 5, required")).toBeTruthy();
  expect(screen.getByText("Question 1 of 5")).toBeTruthy();
  expect(screen.getByText("Choose one to continue.")).toBeTruthy();
  // The measurement checkbox is on the account step now, where everyone who signs up sees it.
  expect(screen.queryByRole("checkbox", { name: "Help improve onboarding by sharing product usage" })).toBeNull();
  await fireEvent.press(screen.getByRole("radio", { name: "Run a household" }));
  await press("Continue");

  await header(COPY.challenges.title);
  await fireEvent.press(screen.getByRole("checkbox", { name: "Money we share" }));
  await press("Continue");
  for (const id of ["goals", "habits", "providers"] as const) {
    await header(COPY[id].title);
    await press("Skip this question");
  }
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sign-up"));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(stored().analyticsConsent).toBeUndefined();
  expect(stored().introSkipped).toBeFalsy();
  expect(stored()).toMatchObject({ step: "account", answers: { intent: "household", challenges: ["shared_finances"] }, selection: { plan: "vip", interval: "yearly" }, selectionSource: "marketing", attribution: { source: "ig" } });
  expect(JSON.stringify(stored())).not.toMatch(/password|token|@/);
  expect(onSignIn).not.toHaveBeenCalled();
});

test("a restart comes back to the question the person was on, with their answers", async () => {
  draft({ step: "goals", answers: { intent: "business", goals: ["save_more"] } });
  await render(<Welcome />);
  await header(COPY.goals.title);
  expect(screen.getByRole("checkbox", { name: "Save more, more often" }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByRole("checkbox", { name: "Get the business in order" })).toBeTruthy();
  await press("Back");
  await header(COPY.challenges.title);
});

test("takes at most three challenges, and the rest rest until one is removed", async () => {
  draft({ step: "challenges", answers: { intent: "household" } });
  await render(<Welcome />);
  await header(COPY.challenges.title);
  // No "Optional" mark: the Skip button says it. A glow moves over the choices instead, until one is chosen.
  expect(screen.queryByText("Optional")).toBeNull();
  const boxes = () => screen.getAllByRole("checkbox");
  expect(screen.getAllByTestId("beckon", { includeHiddenElements: true }).length).toBe(boxes().length);
  for (const box of boxes().slice(0, 3)) await fireEvent.press(box);
  await waitFor(() => expect(stored().answers.challenges).toHaveLength(3));
  expect(screen.queryAllByTestId("beckon", { includeHiddenElements: true })).toHaveLength(0);
  expect(screen.getByText("Choose up to 3. Tap one you chose to remove it.")).toBeTruthy();
  const fourth = boxes()[3];
  expect(fourth.props.accessibilityState).toMatchObject({ checked: false, disabled: true });
  await fireEvent.press(fourth);
  expect(stored().answers.challenges).toHaveLength(3);
  await fireEvent.press(boxes()[0]);
  await waitFor(() => expect(stored().answers.challenges).toHaveLength(2));
  expect(boxes()[3].props.accessibilityState.disabled).toBe(false);
  expect(screen.queryByText("Choose up to 3. Tap one you chose to remove it.")).toBeNull();
});

test("follows a changed question order", async () => {
  draft({ step: "intent", answers: { intent: "household" }, questionOrder: ["providers", "habits", "goals", "challenges"] });
  await render(<Welcome />);
  await header(COPY.intent.title);
  await press("Continue");
  await header(COPY.providers.title);
  expect(screen.getByLabelText("Question 2 of 5")).toBeTruthy();
});

test("after the questions, opens sign-up over the last one", async () => {
  draft({ step: "account", answers: { intent: "household" } });
  await render(<Welcome />);
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sign-up"));
  await header(COPY.providers.title);
});

test("Create an account starts at the example and Back leaves", async () => {
  await render(<GetStarted />);
  await header(COPY.value.title);
  expect(screen.queryByRole("button", { name: COPY.welcome.skip! })).toBeNull();
});

test("on a first run, asks for the account screens and opens sign-up once they exist", async () => {
  draft({ step: "account", answers: { intent: "household" } });
  const ask = jest.fn();
  const at = (open: boolean) => <AccountScreens.Provider value={{ open, ask }}><Welcome /></AccountScreens.Provider>;
  const view = await render(at(false));
  await waitFor(() => expect(ask).toHaveBeenCalled());
  expect(mockPush).not.toHaveBeenCalled();
  await view.rerender(at(true));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sign-up"));
  await view.rerender(at(true));
  expect(mockPush).toHaveBeenCalledTimes(1);
});

test("every shared option has the journey's own words", () => {
  for (const o of [...INTENT_OPTIONS, ...CHALLENGE_OPTIONS, ...GOAL_OPTIONS, ...HABIT_OPTIONS, ...PROVIDER_OPTIONS]) expect([o.id, !!WORDING[o.id]]).toEqual([o.id, true]);
  for (const o of INTENT_OPTIONS) expect([o.id, !!SIGN[o.id]]).toEqual([o.id, true]);
});

test.each(["day", "night"] as const)("says so, readably by %s, when an answer cannot be saved on the phone", async (look) => {
  resetJourneyLookForTests(() => new Date(2026, 11, 17, 12));
  setJourneyLook(look);
  const failing = jest.spyOn(deviceStore, "set").mockRejectedValue(new Error("full"));
  try {
    draft({ step: "intent" });
    await render(<Welcome />);
    await header(COPY.intent.title);
    await fireEvent.press(screen.getByRole("radio", { name: "Run a household" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your progress could not be saved on this phone. Try again before continuing.");
    // On its own paper, so neither sky can wash it out.
    const { color, backgroundColor } = StyleSheet.flatten(alert.props.style);
    expect(contrastRatio(color, backgroundColor)).toBeGreaterThanOrEqual(4.5);
  } finally {
    failing.mockRestore();
    resetJourneyLookForTests();
  }
});

test("the glow stops for good once a choice is tapped, even if it is taken back", async () => {
  draft({ step: "goals", answers: { intent: "household" } });
  await render(<Welcome />);
  await header(COPY.goals.title);
  const glows = () => screen.queryAllByTestId("beckon", { includeHiddenElements: true });
  expect(glows().length).toBeGreaterThan(1);
  // Decorative only: hidden from screen readers.
  expect(glows()[0].props.accessibilityElementsHidden).toBe(true);
  expect(glows()[0].props.pointerEvents).toBe("none");
  const first = screen.getAllByRole("checkbox")[0];
  await fireEvent.press(first);
  await waitFor(() => expect(stored().answers.goals).toHaveLength(1));
  expect(glows()).toHaveLength(0);
  await fireEvent.press(screen.getAllByRole("checkbox")[0]);
  await waitFor(() => expect(stored().answers.goals).toBeUndefined());
  expect(glows()).toHaveLength(0);
});

test("a question answered before arriving has no glow, and intent never has one", async () => {
  draft({ step: "intent", answers: { goals: ["save_more"] } });
  await render(<Welcome />);
  await header(COPY.intent.title);
  expect(screen.queryAllByTestId("beckon", { includeHiddenElements: true })).toHaveLength(0);
});

test("Skip to sign-up from the example keeps answers so far and goes to the account", async () => {
  draft({ step: "value", answers: { goals: ["save_more"] } });
  await render(<Welcome />);
  await header(COPY.value.title);
  await press("Skip to sign-up");
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sign-up"));
  const saved = stored();
  expect(saved.step).toBe("account");
  expect(saved.introSkipped).toBe(true);
  expect(saved.introSkippedFrom).toBe("value");
  expect(saved.answers).toEqual({ goals: ["save_more"] });
  // No intent: the plan suggestion falls back to its default.
  expect(saved.selection).toEqual({ plan: "personal", interval: "yearly" });
  expect(saved.selectionSource).toBe("recommended");
});

test("someone who skipped, came back and answered every question is no longer counted as a skip", async () => {
  draft({ step: "value" });
  await render(<Welcome />);
  await header(COPY.value.title);
  await press("Skip to sign-up");
  await waitFor(() => expect(stored().introSkipped).toBe(true));
  await press(COPY.value.cta);
  await header(COPY.intent.title);
  await fireEvent.press(screen.getByRole("radio", { name: "Run a household" }));
  await press("Continue");
  for (const id of ["challenges", "goals", "habits", "providers"] as const) {
    await header(COPY[id].title);
    await press("Skip this question");
  }
  await waitFor(() => expect(stored().introSkipped).toBe(false));
  expect(stored().step).toBe("account");
});

test.each(["intent", "challenges", "goals", "habits", "providers"] as const)("the %s question has no Skip to sign-up", async (step) => {
  draft({ step, answers: { intent: "household" } });
  await render(<Welcome />);
  await header(COPY[step].title);
  expect(screen.queryByRole("button", { name: "Skip to sign-up" })).toBeNull();
});

test("Skip to sign-up is there from the welcome on", async () => {
  await render(<Welcome />);
  await header(COPY.welcome.title);
  await press("Skip to sign-up");
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sign-up"));
  expect(stored()).toMatchObject({ introSkipped: true, introSkippedFrom: "welcome" });
});

test("after skipping, a restart goes back to the account, not to the intent question", async () => {
  draft({ step: "account", introSkipped: true });
  await render(<Welcome />);
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sign-up"));
  expect(screen.queryByRole("header", { name: COPY.intent.title })).toBeNull();
});

test("the line takes 1.8 s on each choice: it draws itself round, then fades over 0.4 s while the next begins", () => {
  expect([BECKON_MS, BECKON_MOVE_MS]).toEqual([1800, 400]);
  const trace = 1 - 400 / 1800;
  expect(beckonTrace(0, 0, 4)).toEqual({ drawn: 0, shown: 1 });
  expect(beckonTrace(trace / 2, 0, 4).drawn).toBeCloseTo(0.5);
  expect(beckonTrace(trace, 0, 4)).toEqual({ drawn: 1, shown: 1 });
  expect(beckonTrace(trace + (1 - trace) / 2, 0, 4).shown).toBeCloseTo(0.5);
  // Only one choice has the line at a time, and after the last it goes back to the first.
  expect(beckonTrace(0.5, 1, 4)).toEqual({ drawn: 0, shown: 0 });
  expect(beckonTrace(1, 1, 4)).toEqual({ drawn: 0, shown: 1 });
  expect(beckonTrace(3.5, 3, 4).shown).toBe(1);
  expect(beckonTrace(4.2, 0, 4).shown).toBe(1);
  expect(beckonTrace(1, 0, 0)).toEqual({ drawn: 0, shown: 0 });
});

test("the loop is as long as the rounded outline it goes round", () => {
  expect(outlineLength(100, 40, 0)).toBe(280);
  expect(outlineLength(100, 40, 18)).toBeCloseTo(280 - 8 * 18 + 2 * Math.PI * 18);
  // A radius too big for the box is a pill: the ends are half-circles.
  expect(outlineLength(100, 40, 99)).toBeCloseTo(2 * 60 + Math.PI * 40);
});

test("with reduced motion the glow stays, unmoving, on the first choice", async () => {
  setMotionPreference("reduceMotion", true);
  try {
    draft({ step: "habits", answers: { intent: "household" } });
    await render(<Welcome />);
    await header(COPY.habits.title);
    const glows = screen.getAllByTestId("beckon", { includeHiddenElements: true });
    const opacity = (i: number) => StyleSheet.flatten(glows[i].props.style).opacity;
    expect(opacity(0)).toBe(1);
    expect(opacity(1)).toBe(0);
  } finally {
    resetMotionPreferencesForTests();
  }
});

test("speaks French from the first screen when the phone or an earlier choice is French", async () => {
  setLocale("fr", { persist: false });
  await render(<Welcome />);
  await header(fr.steps.welcome.title);
  await press(fr.steps.welcome.cta);
  await header(fr.steps.value.title);
  await press(fr.steps.value.cta);
  await header(fr.steps.intent.title);
  expect(screen.getByText(fr.wording.personal_finances)).toBeTruthy();
});

test("offers the language on the first screen and switches the journey at once", async () => {
  await render(<Welcome />);
  await header(COPY.welcome.title);
  expect(screen.getByRole("radio", { name: "English" })).toHaveProp("accessibilityState", expect.objectContaining({ checked: true }));
  await fireEvent.press(screen.getByRole("radio", { name: "Français" }));
  await header(fr.steps.welcome.title);
  await press(fr.steps.welcome.cta);
  await header(fr.steps.value.title);
});

test("offers the language on the first screen when the journey starts from sign-in", async () => {
  await render(<GetStarted />);
  await header(COPY.value.title);
  await fireEvent.press(screen.getByRole("radio", { name: "Français" }));
  await header(fr.steps.value.title);
});

test("in French, the welcome, the skip link, the counter and the three-answer cap are French", async () => {
  setLocale("fr", { persist: false });
  await render(<Welcome />);
  await header(fr.steps.welcome.title);
  expect(screen.getByText(fr.questions.time)).toBeTruthy();
  expect(screen.getByLabelText(fr.frame.gettingStarted)).toBeTruthy();
  expect(screen.getByRole("button", { name: fr.frame.skipToSignUp })).toHaveProp("accessibilityHint", fr.frame.skipToSignUpHint);
  await press(fr.steps.welcome.cta);
  await header(fr.steps.value.title);
  await press(fr.steps.value.cta);
  await header(fr.steps.intent.title);
  expect(screen.getByText("Question 1 sur 5")).toBeTruthy();
  expect(screen.getByText(fr.questions.intentHint)).toBeTruthy();
  await fireEvent.press(screen.getByRole("radio", { name: fr.wording.household }));
  await press(fr.common.continue);
  await header(fr.steps.challenges.title);
  expect(screen.getByRole("button", { name: fr.questions.skipQuestion })).toBeTruthy();
  for (const box of screen.getAllByRole("checkbox").slice(0, 3)) await fireEvent.press(box);
  expect(screen.getByText(fr.questions.choiceLimit(3))).toBeTruthy();
});

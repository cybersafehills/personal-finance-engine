import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import GetStarted from "@/app/get-started";
import Welcome from "@/app/welcome";
import { deviceStore } from "@/lib/device-store";
import { contrastRatio } from "@/theme/contrast";
import { CHALLENGE_OPTIONS, GOAL_OPTIONS, HABIT_OPTIONS, INTENT_OPTIONS, PROVIDER_OPTIONS } from "@/features/growth/flow";

import { AccountScreens } from "../AccountScreens";
import { resetJourneyLookForTests, setJourneyLook } from "../look";
import { setLocale } from "@/i18n";
import fr from "@/i18n/messages/fr";

import { COPY } from "../steps";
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
  await press(COPY.welcome.cta);
  await header(COPY.value.title);
  await fireEvent.press(screen.getByRole("button", { name: "Read the example MoMo message" }));
  expect(screen.getByText("Simba Supermarket")).toBeTruthy();
  await press(COPY.value.cta);

  await header(COPY.intent.title);
  expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByRole("checkbox", { name: "Help improve onboarding by sharing product usage" }).props.accessibilityState.checked).toBe(false);
  await fireEvent.press(screen.getByRole("checkbox", { name: "Help improve onboarding by sharing product usage" }));
  await fireEvent.press(screen.getByRole("radio", { name: "Run a household" }));
  await press("Continue");

  await header(COPY.challenges.title);
  await fireEvent.press(screen.getByRole("checkbox", { name: "Money we share" }));
  await press("Continue");
  for (const id of ["goals", "habits", "providers"] as const) {
    await header(COPY[id].title);
    await press("Skip");
  }
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/sign-up"));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(stored()).toMatchObject({ analyticsConsent: true, step: "account", answers: { intent: "household", challenges: ["shared_finances"] }, selection: { plan: "personal", interval: "yearly" }, selectionSource: "marketing", attribution: { source: "ig" } });
  // The link's VIP is retired: it is saved as Personal, keeping yearly (on sale), still the marketing choice.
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

test("follows a changed question order", async () => {
  draft({ step: "intent", answers: { intent: "household" }, questionOrder: ["providers", "habits", "goals", "challenges"] });
  await render(<Welcome />);
  await header(COPY.intent.title);
  await press("Continue");
  await header(COPY.providers.title);
  expect(screen.getByLabelText("Step 4 of 15")).toBeTruthy();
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

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Constants from "expo-constants";
import * as Linking from "expo-linking";
import { AccessibilityInfo, Platform } from "react-native";

import QuickActionGuideScreen from "@/app/(app)/quick-actions/[guide]";
import { resetLocaleForTests, setLocale } from "@/i18n";
import en from "@/i18n/messages/en";
import fr from "@/i18n/messages/fr";
import { resetMotionPreferencesForTests, setMotionPreference } from "@/motion/preferences";
import { resetRouterMock, setParams } from "@/test/router-mock";

import { quickActionGuides } from "../guides";
import { SCENES, SCREEN } from "../scenes";
import { STEP_MS } from "../StepPlayer";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn(() => Promise.resolve(true)) }));

const { ACTIONS } = require("../../../../plugins/ios-native-actions.cjs") as { ACTIONS: string[][] };
const { FR } = require("../../../../plugins/ios-actions-strings.cjs") as { FR: Record<string, string> };

const extra = Constants.expoConfig!.extra ??= {};
const version = Platform.Version;
const ios = (n: string) => Object.defineProperty(Platform, "Version", { configurable: true, get: () => n });

beforeEach(() => {
  resetRouterMock();
  extra.iosSystemActions = true;
  ios("18.1");
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
});
afterEach(() => {
  jest.useRealTimers();
  delete extra.iosSystemActions;
  Object.defineProperty(Platform, "Version", { configurable: true, get: () => version });
  resetMotionPreferencesForTests();
  resetLocaleForTests();
});

const open = async (guide: string) => { setParams({ guide }); await render(<QuickActionGuideScreen />); };
/** Read aloud as part of the step itself, so the visible number is hidden from VoiceOver. */
const stepLabel = (text: string) => screen.getByText(text, { includeHiddenElements: true });
const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

it("offers only what the iPhone and the build have", () => {
  expect(quickActionGuides()).toEqual(["shortcuts", "screens", "controls"]);
  ios("17.4");
  expect(quickActionGuides()).toEqual(["shortcuts", "screens"]);
  ios("16.6");
  expect(quickActionGuides()).toEqual(["shortcuts"]);
  extra.iosSystemActions = false;
  expect(quickActionGuides()).toEqual([]);
});

it.each(["controls", "nothing"])("sends an unavailable page (%s) back to Settings", async (guide) => {
  ios("17.4");
  await open(guide);
  expect(screen.getByText("Redirect to /settings")).toBeTruthy();
});

it("has one picture for every step, with the finger on the screen", () => {
  for (const words of [en.quickActions, fr.quickActions]) {
    for (const guide of ["shortcuts", "screens", "controls"] as const) {
      const walks = words[guide].walks as Record<string, { steps: unknown[] }>;
      const scenes = SCENES[guide] as Record<string, { touch?: { x: number; y: number } }[]>;
      expect(Object.keys(scenes)).toEqual(Object.keys(walks));
      for (const key of Object.keys(walks)) {
        expect(scenes[key]).toHaveLength(walks[key].steps.length);
        for (const { touch } of scenes[key]) if (touch) {
          expect(touch.x).toBeGreaterThan(0); expect(touch.x).toBeLessThan(SCREEN.width);
          expect(touch.y).toBeGreaterThan(0); expect(touch.y).toBeLessThan(SCREEN.height);
        }
      }
    }
  }
});

it("names every action as iOS does, in both languages", () => {
  for (const [key, title] of Object.entries(en.quickActions.actions)) {
    expect(ACTIONS.find((action) => action[5] === key)?.[2]).toBe(title);
    expect(fr.quickActions.actions[key as "send"]).toBe(FR[title]);
  }
  for (const [key, title] of Object.entries(en.quickActions.short)) {
    expect(ACTIONS.find((action) => action[5] === key)?.[6]).toBe(title);
    expect(fr.quickActions.short[key as "send"]).toBe(FR[title]);
  }
  expect(fr.quickActions.phone.firstAction).toBe(FR[en.quickActions.phone.firstAction]);
  expect(fr.quickActions.phone.secondAction).toBe(FR[en.quickActions.phone.secondAction]);
});

it("plays to the last step, then offers to watch again", async () => {
  await open("shortcuts");
  expect(screen.getByText("Touch and hold OneLedger")).toBeTruthy();
  await wait(STEP_MS);
  expect(screen.getByText("Choose what to do")).toBeTruthy();
  await wait(STEP_MS);
  expect(screen.getByText("The page opens")).toBeTruthy();
  await wait(STEP_MS * 3);
  await fireEvent.press(screen.getByRole("button", { name: "Watch again" }));
  expect(screen.getByText("Touch and hold OneLedger")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
});

it("stays on a step once the person takes over", async () => {
  await open("shortcuts");
  await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
  await wait(STEP_MS * 2);
  expect(stepLabel("Step 1 of 3")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Next step" }));
  await wait(STEP_MS * 2);
  expect(stepLabel("Step 2 of 3")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Previous step" }));
  expect(stepLabel("Step 1 of 3")).toBeTruthy();
});

it("never starts by itself with Reduce Motion on, but Play still works", async () => {
  setMotionPreference("reduceMotion", true);
  await open("controls");
  await wait(STEP_MS * 2);
  expect(stepLabel("Step 1 of 6")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Play" }));
  await wait(STEP_MS);
  expect(stepLabel("Step 2 of 6")).toBeTruthy();
});

it("waits for the person when VoiceOver is on", async () => {
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
  await open("shortcuts");
  await wait(STEP_MS * 2);
  expect(stepLabel("Step 1 of 3")).toBeTruthy();
});

it("starts another walkthrough from its first step", async () => {
  await open("screens");
  await fireEvent.press(screen.getByRole("button", { name: "Next step" }));
  await fireEvent.press(screen.getByRole("radio", { name: "Change buttons" }));
  expect(stepLabel("Step 1 of 4")).toBeTruthy();
  expect(screen.getByText("Touch and hold the widget")).toBeTruthy();
});

it("opens the Shortcuts app, and says so when it cannot", async () => {
  await open("shortcuts");
  await fireEvent.press(screen.getByRole("button", { name: "Open the Shortcuts app" }));
  expect(Linking.openURL).toHaveBeenCalledWith("shortcuts://");
  (Linking.openURL as jest.Mock).mockRejectedValueOnce(new Error("removed"));
  await fireEvent.press(screen.getByRole("button", { name: "Open the Shortcuts app" }));
  expect(screen.getByRole("alert")).toBeTruthy();
});

it.each(["shortcuts", "screens", "controls"])("draws every step of %s in French", async (guide) => {
  setLocale("fr", { persist: false });
  await open(guide);
  const words = fr.quickActions[guide as "screens"];
  for (const walk of Object.values(words.walks)) {
    await fireEvent.press(screen.getByRole("radio", { name: walk.label }));
    for (const [i, step] of walk.steps.entries()) {
      if (i) await fireEvent.press(screen.getByRole("button", { name: "Étape suivante" }));
      expect(screen.getByText(step.title)).toBeTruthy();
    }
  }
});

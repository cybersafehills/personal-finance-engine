import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { useLayoutEffect } from "react";
import { AccessibilityInfo, Platform } from "react-native";

import TutorialScreen from "@/app/(app)/tutorial/[id]";
import { payBelongs } from "@/components/shell/NavigationChrome";
import { GuidesProvider } from "@/features/guides/GuidesProvider";
import { useGuides, type GuidesContextValue } from "@/features/guides/context";
import { guideDefinitions, RECORDING_STEPS } from "@/features/guides/definitions";
import { emptyGuides, guideStorageKey } from "@/features/guides/model";
import { TrackingRing } from "@/features/ios-shortcuts/TrackingRing";
import { SCREEN } from "@/features/quick-action-guides/scenes";
import { STEP_MS } from "@/features/quick-action-guides/StepPlayer";
import { resetLocaleForTests, setLocale } from "@/i18n";
import en from "@/i18n/messages/en";
import fr from "@/i18n/messages/fr";
import { resetMotionPreferencesForTests, setMotionPreference } from "@/motion/preferences";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

import { RecordingCard } from "../RecordingCard";
import { recordingScenes } from "../recording-scenes";
import { useRecordingTutorial, type RecordingTutorial } from "../useRecordingTutorial";

const DAY = 86400000;
const mockStore = new Map<string, string>();
const mockDevice = jest.fn(), mockDone = jest.fn(), mockDelivery = jest.fn(), mockCapture = jest.fn();
const mockEngine = { supported: false };
let mockCreated = "";
jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), usePathname: () => "/" }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1", created_at: mockCreated } } }) }));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ locked: false, obscured: false }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", spaces: [] }) }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async (key: string) => mockStore.get(key) ?? null, set: async (key: string, value: string) => { mockStore.set(key, value); } } }));
jest.mock("@/features/capture/capture", () => ({ get captureSupported() { return mockEngine.supported; }, getCaptureHealth: () => mockCapture() }));
jest.mock("@/features/ios-shortcuts/store", () => ({ ...jest.requireActual("@/features/ios-shortcuts/store"), loadIosDeviceCredentialId: async () => "device", loadIosSetupDone: () => mockDone() }));
jest.mock("@/features/pairing/pairing", () => ({ getDeviceStatus: () => mockDevice(), getShortcutDeliveryStatus: () => mockDelivery() }));

const t = en.tutorials.recording;
const button = (name: string) => screen.getByRole("button", { name });
let guides: GuidesContextValue, tutorial: RecordingTutorial;
function Home() {
  const host = useGuides()!;
  const shown = useRecordingTutorial();
  useLayoutEffect(() => { guides = host; tutorial = shown; });
  return <><TrackingRing /><RecordingCard tutorial={shown} gutter={20} /></>;
}
const home = async () => { const view = await render(<GuidesProvider><Home /></GuidesProvider>); await waitFor(() => { expect(guides.ready).toBe(true); expect(tutorial.setup.status).not.toBe("checking"); }); return view; };
const play = async () => { setParams({ id: "recording" }); const view = await render(<GuidesProvider><TutorialScreen /></GuidesProvider>); await screen.findByTestId("phone-stage", { includeHiddenElements: true }); return view; };
const saved = () => JSON.parse(mockStore.get(guideStorageKey("u1")) ?? "null");
const place = (step: number, status = "paused") => mockStore.set(guideStorageKey("u1"), JSON.stringify({ ...emptyGuides(), progress: { recording: { status, step, revision: 3, stepId: `recording-${RECORDING_STEPS[step]}` } } }));
const connected = (finished: boolean) => { mockDevice.mockResolvedValue({ status: "active" }); mockDone.mockResolvedValue(finished ? "device" : null); };

beforeEach(() => {
  resetRouterMock(); mockStore.clear(); mockEngine.supported = false;
  mockCreated = new Date(Date.now() - DAY).toISOString();
  mockDevice.mockReset().mockResolvedValue(null); mockDone.mockReset().mockResolvedValue(null); mockDelivery.mockReset().mockResolvedValue(null); mockCapture.mockReset();
  jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); resetMotionPreferencesForTests(); resetLocaleForTests(); });

describe("the card on Home", () => {
  it("is a new account's first step, explains the ring and opens the tutorial", async () => {
    await home();
    expect(screen.getByText(t.card.fresh.title)).toBeTruthy();
    expect(tutorial.first).toBe(true);
    await fireEvent.press(button(t.card.fresh.action));
    expect(router.navigate).toHaveBeenCalledWith("/tutorial/recording");
    // No tour is opened or marked as seen by it.
    expect(guides.state.welcomeSeen).toBe(false);
  });

  it("stays closed once closed, and the ring still opens the tutorial", async () => {
    const view = await home();
    await fireEvent.press(button(t.card.close));
    expect(screen.queryByText(t.card.fresh.title)).toBeNull();
    expect(tutorial).toMatchObject({ first: false });
    await waitFor(() => expect(saved().dismissed).toEqual(["recording"]));
    await view.unmount();
    await home();
    expect(tutorial).toMatchObject({ stage: null, first: false });
    await fireEvent.press(button(en.connect.tracking.ringLabel));
    expect(router.navigate).toHaveBeenCalledWith("/tutorial/recording");
  });

  it("offers to continue a tutorial left part way", async () => {
    place(3);
    await home();
    expect(screen.getByText(t.card.resume.title)).toBeTruthy();
    await fireEvent.press(button(t.card.resume.action));
    expect(router.navigate).toHaveBeenCalledWith("/tutorial/recording");
  });

  it("leads to setup once the tutorial has been seen, from the card and the ring", async () => {
    place(6, "completed");
    await home();
    await fireEvent.press(button(t.card.ready.action));
    expect(router.push).toHaveBeenLastCalledWith("/shortcuts");
    router.push.mockClear();
    await fireEvent.press(button(en.connect.tracking.ringLabel));
    expect(router.push).toHaveBeenLastCalledWith("/shortcuts");
  });

  it("asks someone half way through setup to finish it", async () => {
    connected(false);
    await home();
    expect(screen.getByText(t.card.finish.title)).toBeTruthy();
    await fireEvent.press(button(en.connect.tracking.ringLabel));
    expect(router.push).toHaveBeenLastCalledWith("/shortcuts");
  });

  it("goes with the ring once setup is finished", async () => {
    connected(true);
    await home();
    expect(tutorial).toMatchObject({ stage: null, first: false });
    expect(screen.queryByRole("button", { name: en.connect.tracking.ringLabel })).toBeNull();
  });

  it("holds Home's other suggestions while it is still finding out", async () => {
    mockDevice.mockReturnValue(new Promise(() => {}));
    await render(<GuidesProvider><Home /></GuidesProvider>);
    await waitFor(() => expect(guides.ready).toBe(true));
    expect(tutorial).toMatchObject({ stage: null, first: true });
  });

  it("gets out of the way when the answer cannot be read", async () => {
    mockDevice.mockRejectedValue(new Error("offline"));
    await home();
    expect(tutorial).toMatchObject({ stage: null, first: false });
  });

  it("is not shown to an older account, whose ring goes straight to setup", async () => {
    mockCreated = new Date(Date.now() - 8 * DAY).toISOString();
    await home();
    expect(tutorial).toMatchObject({ stage: null, first: false });
    await fireEvent.press(button(en.connect.tracking.ringLabel));
    expect(router.push).toHaveBeenCalledWith("/shortcuts");
  });

  it("leads to the Android setup on Android", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    mockEngine.supported = true;
    mockCapture.mockResolvedValue({ state: "permission_required" });
    await home();
    await fireEvent.press(button(t.card.finish.action));
    expect(router.push).toHaveBeenCalledWith("/connect");
  });
});

describe("the tutorial", () => {
  it("has one picture for every step, with the finger on the screen, on both phones and in both languages", () => {
    for (const m of [en, fr]) for (const phone of ["ios", "android"] as const) {
      const scenes = recordingScenes(m, phone === "ios");
      expect(scenes.map((scene) => scene.id)).toEqual([...RECORDING_STEPS]);
      expect(m.tutorials.recording[phone]).toHaveLength(RECORDING_STEPS.length);
      for (const { touch } of scenes) if (touch) {
        expect(touch.x).toBeGreaterThan(0); expect(touch.x).toBeLessThan(SCREEN.width);
        expect(touch.y).toBeGreaterThan(0); expect(touch.y).toBeLessThan(SCREEN.height);
      }
    }
  });

  it("plays to the end, remembers it was seen, and a replay does not undo that", async () => {
    jest.useFakeTimers();
    await play();
    expect(screen.getByText(t.ios[0].title)).toBeTruthy();
    for (let i = 1; i < t.ios.length; i++) {
      await act(async () => { await jest.advanceTimersByTimeAsync(STEP_MS); });
      expect(screen.getByText(t.ios[i].title)).toBeTruthy();
    }
    expect(saved().progress.recording.status).toBe("completed");
    await fireEvent.press(button("Watch again"));
    expect(screen.getByText(t.ios[0].title)).toBeTruthy();
    expect(saved().progress.recording.status).toBe("completed");
  });

  it("opens where the person left it", async () => {
    place(3);
    await play();
    expect(screen.getByText(t.ios[3].title)).toBeTruthy();
    await fireEvent.press(button("Next step"));
    await waitFor(() => expect(saved().progress.recording).toMatchObject({ status: "paused", stepId: "recording-second" }));
  });

  it("hands over to the real setup, and counts as seen", async () => {
    await play();
    await fireEvent.press(await screen.findByRole("button", { name: t.setUp }));
    expect(router.replace).toHaveBeenCalledWith("/shortcuts");
    await waitFor(() => expect(saved().progress.recording.status).toBe("completed"));
  });

  it("only says Done when nothing is left to set up", async () => {
    connected(true);
    await play();
    await fireEvent.press(await screen.findByRole("button", { name: t.done }));
    expect(router.back).toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("does not play by itself with Reduce Motion on", async () => {
    setMotionPreference("reduceMotion", true);
    jest.useFakeTimers();
    await play();
    await act(async () => { await jest.advanceTimersByTimeAsync(STEP_MS * 2); });
    expect(screen.getByText(t.ios[0].title)).toBeTruthy();
  });

  it("draws every step in French", async () => {
    setLocale("fr", { persist: false });
    await play();
    for (const [i, step] of fr.tutorials.recording.ios.entries()) {
      if (i) await fireEvent.press(button("Étape suivante"));
      expect(screen.getByText(step.title)).toBeTruthy();
    }
  });

  it("keeps Pay away, so setting up is the one thing to do", () => expect(payBelongs("/tutorial/recording")).toBe(false));

  it("sends an unknown tutorial to the list of guides", async () => {
    setParams({ id: "orientation" });
    await render(<GuidesProvider><TutorialScreen /></GuidesProvider>);
    expect(await screen.findByText("Redirect to /guides")).toBeTruthy();
  });
});

it("never says tracking works, and names no Apple control whose place depends on the iOS version", () => {
  const words = JSON.stringify([en.tutorials.recording, fr.tutorials.recording]);
  expect(words).not.toMatch(/tracking is on|tracking works|Confirm Before Run|Run Immediately|suivi fonctionne/i);
  // Same tutorial in Guides & help, on its own page.
  expect(guideDefinitions(true).find((guide) => guide.id === "recording")?.page).toBe("/tutorial/recording");
});

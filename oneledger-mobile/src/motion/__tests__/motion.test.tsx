import { haptic, resetHapticsForTests } from "@/motion/haptics";
import {
  getMotionPreferences, loadMotionPreferences, MOTION_PREFERENCES_KEY, parsePreferences,
  resetMotionPreferencesForTests, setMotionPreference,
} from "@/motion/preferences";

const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: { get: async (k: string) => mockStore.get(k) ?? null, set: async (k: string, v: string) => void mockStore.set(k, v) },
}));
const mockHaptics = {
  selectionAsync: jest.fn(async () => {}),
  impactAsync: jest.fn(async () => {}),
  notificationAsync: jest.fn(async () => {}),
  performAndroidHapticsAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy", Rigid: "rigid" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" },
  AndroidHaptics: { Segment_Tick: "segment-tick", Context_Click: "context-click", Virtual_Key: "virtual-key", Long_Press: "long-press", Confirm: "confirm", Reject: "reject" },
};
jest.mock("expo-haptics", () => mockHaptics);

let now = 1_000;
beforeEach(() => {
  mockStore.clear();
  resetMotionPreferencesForTests();
  resetHapticsForTests();
  jest.clearAllMocks();
  jest.spyOn(Date, "now").mockImplementation(() => (now += 1_000));
});
afterEach(() => jest.restoreAllMocks());

describe("motion preferences", () => {
  it("falls back to the defaults for missing or damaged storage", () => {
    const defaults = { reduceMotion: false, haptics: true, celebrations: true };
    expect(parsePreferences(null)).toEqual(defaults);
    expect(parsePreferences("{nonsense")).toEqual(defaults);
    expect(parsePreferences('{"haptics":"no"}')).toEqual(defaults);
    expect(parsePreferences('{"haptics":false}')).toEqual({ ...defaults, haptics: false });
  });

  it("saves a choice and loads it again", async () => {
    setMotionPreference("celebrations", false);
    expect(JSON.parse(mockStore.get(MOTION_PREFERENCES_KEY)!)).toMatchObject({ celebrations: false });
    resetMotionPreferencesForTests();
    await loadMotionPreferences();
    expect(getMotionPreferences().celebrations).toBe(false);
  });

  it("keeps a choice made while the stored one was still loading", async () => {
    mockStore.set(MOTION_PREFERENCES_KEY, '{"haptics":true}');
    const loading = loadMotionPreferences();
    setMotionPreference("haptics", false);
    await loading;
    expect(getMotionPreferences().haptics).toBe(false);
  });
});

describe("haptics", () => {
  it("maps a meaning to the platform's feedback", () => {
    haptic("selection");
    haptic("success");
    expect(mockHaptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(mockHaptics.notificationAsync).toHaveBeenCalledWith("success");
  });

  it("is silent when switched off", () => {
    setMotionPreference("haptics", false);
    haptic("selection");
    expect(mockHaptics.selectionAsync).not.toHaveBeenCalled();
  });

  it("treats two events in the same instant as one", () => {
    jest.spyOn(Date, "now").mockReturnValue(50_000);
    haptic("selection");
    haptic("selection");
    expect(mockHaptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it("never throws when the motor refuses", () => {
    mockHaptics.selectionAsync.mockImplementationOnce(() => { throw new Error("unavailable"); });
    expect(() => haptic("selection")).not.toThrow();
  });
});

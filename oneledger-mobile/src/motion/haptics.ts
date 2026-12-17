import { Platform } from "react-native";

import { getMotionPreferences } from "./preferences";
import { gesture } from "./tokens";

// One door to the vibration motor. Screens name what happened; the mapping to
// each platform lives here. Silent where unsupported (web, a build without the
// native module) and when the user has switched haptics off. The phone's own
// haptic settings are applied by the operating system underneath.

export type HapticKind =
  | "selection"
  | "light"
  | "medium"
  | "strong"
  | "success"
  | "warning"
  | "error"
  | "confirm"
  | "boundary";

type Engine = typeof import("expo-haptics");
let engine: Engine | null | undefined;

function load(): Engine | null {
  if (engine !== undefined) return engine;
  engine = null;
  if (Platform.OS === "web") return engine;
  try {
    // Loaded on first use: an installed build made before expo-haptics was
    // added has no native module, and a top-level import would crash it.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    engine = require("expo-haptics") as Engine;
  } catch {
    engine = null;
  }
  return engine;
}

function play(h: Engine, kind: HapticKind): Promise<void> {
  if (Platform.OS === "android") {
    // performAndroidHapticsAsync follows the system's haptic setting and needs
    // no vibration motor workaround.
    const type = {
      selection: h.AndroidHaptics.Segment_Tick,
      light: h.AndroidHaptics.Context_Click,
      medium: h.AndroidHaptics.Virtual_Key,
      strong: h.AndroidHaptics.Long_Press,
      success: h.AndroidHaptics.Confirm,
      warning: h.AndroidHaptics.Reject,
      error: h.AndroidHaptics.Reject,
      confirm: h.AndroidHaptics.Confirm,
      boundary: h.AndroidHaptics.Context_Click,
    }[kind];
    return h.performAndroidHapticsAsync(type);
  }
  switch (kind) {
    case "selection": return h.selectionAsync();
    case "light": return h.impactAsync(h.ImpactFeedbackStyle.Light);
    case "medium": return h.impactAsync(h.ImpactFeedbackStyle.Medium);
    case "strong": return h.impactAsync(h.ImpactFeedbackStyle.Heavy);
    case "boundary": return h.impactAsync(h.ImpactFeedbackStyle.Rigid);
    case "warning": return h.notificationAsync(h.NotificationFeedbackType.Warning);
    case "error": return h.notificationAsync(h.NotificationFeedbackType.Error);
    case "success":
    case "confirm": return h.notificationAsync(h.NotificationFeedbackType.Success);
  }
}

let last = 0;

export function haptic(kind: HapticKind): void {
  if (!getMotionPreferences().haptics) return;
  const now = Date.now();
  if (now - last < gesture.hapticMinInterval) return;
  const h = load();
  if (!h) return;
  last = now;
  try {
    void Promise.resolve(play(h, kind)).catch(() => {});
  } catch {
    // Feedback is never worth an error.
  }
}

export function resetHapticsForTests(): void {
  engine = undefined;
  last = 0;
}

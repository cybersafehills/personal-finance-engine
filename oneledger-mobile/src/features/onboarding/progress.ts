import type { SetupState } from "./service";

export type SetupFormStep = "profile" | "preferences" | "intent" | "tracking" | "account";

/** Resume from server-confirmed progress rather than replaying or skipping questions. */
export function initialSetupStep(saved: SetupState | null, hasTracking: boolean): SetupFormStep {
  if (saved?.step === "preferences") return "preferences";
  if (saved?.step === "setup") return saved.intent && hasTracking ? "tracking" : "intent";
  return "profile";
}

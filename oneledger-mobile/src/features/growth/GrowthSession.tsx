import { useEffect } from "react";
import { AppState } from "react-native";
import { useSession } from "@/features/auth/SessionProvider";
import { loadGrowthProfile } from "./profile";
import { connectGrowthTelemetry, disconnectGrowthTelemetry } from "./telemetry";
import { trackGrowth } from "./analytics";

/**
 * Starts measurement for the signed-in account. It waits for the second factor:
 * the database refuses reads from a session that has not used one, and nothing
 * here is worth a failed request on the verification screen.
 */
export function GrowthSession() {
  const { session, mfaRequired } = useSession();
  const userId = mfaRequired ? null : session?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let disconnect: (() => void) | undefined;
    let appState: {remove():void} | undefined;
    void loadGrowthProfile().then(async profile => {
      if (cancelled || !profile || (profile.userId && profile.userId !== userId)) return;
      const stop = await connectGrowthTelemetry(userId, profile.analyticsConsent);
      if (cancelled) { stop(); return; }
      disconnect = stop;
      const opened = () => trackGrowth("app_opened", {}, `open-${userId}-${Date.now()}`);
      opened();
      appState = AppState.addEventListener("change", state => { if (state === "active") opened(); });
      trackGrowth("registration_completed", {}, `registration-${userId}`);
      trackGrowth("verification_completed", {}, `verification-${userId}`);
    }).catch(() => {});
    return () => { cancelled = true; appState?.remove(); disconnect?.(); disconnectGrowthTelemetry(); };
  }, [userId]);
  return null;
}

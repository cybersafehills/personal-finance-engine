import { router, usePathname } from "expo-router";
import { useEffect, useRef } from "react";

import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { isHomePath } from "@/components/shell/useChromeScroll";
import { useSession } from "@/features/auth/SessionProvider";
import { readLastShown, rememberShown } from "./lastShown";
import { explicitNavigationReceived, pendingNativeAction } from "@/features/native-actions/routes";

import { resolveExperience, startDestination, type ResolvedExperience } from "../../../../web/shared/app-experience";
import { loadDiscovery } from "./discovery";
import { loadFavorites } from "./favorites";
import { loadPayPrompt } from "./payPrompt";
import { loadExperience, useExperienceSnapshot } from "./store";

/** The Express destination when assisted pay is off: the Pay tab (features/app-experience/ExpressHome.tsx). */
export const EXPRESS_PATH = "/pay";
/** The keypad Pay screen: what the Pay button opens when assisted pay is on. */
export const KEYPAD_PAY_PATH = "/pay-new";

/**
 * Where Express (shown as Minimal mode) opens: the keypad Pay screen the orange Pay
 * button opens, so "opens on Pay" means one screen, not two. Without assisted pay,
 * the Pay start screen.
 */
export function expressDestination(assistedOn: boolean | undefined): string {
  return assistedOn ? KEYPAD_PAY_PATH : EXPRESS_PATH;
}
/** After this long without an answer, the launch stays where it is (Classic): never a late, surprising jump. */
export const LAUNCH_DECISION_TIMEOUT_MS = 2500;

// One decision per sign-in per app process. A cold start is a new process;
// signing in again (as anyone) is a new sign-in, keyed by the session's
// last_sign_in_at, which token refreshes and app-lock unlocks don't change.
// Returning from the background keeps this, so a resumed app never jumps away
// from what the person was doing.
let decidedFor: string | null = null;
export const resetLaunchDecisionForTests = () => {
  decidedFor = null;
};

/** The signed-in id, or null where this runs outside the session (isolated screens in tests). */
function useSignedInId(): string | null {
  try {
    return useSession().session?.user.id ?? null;
  } catch {
    return null;
  }
}

/** The effective experience for the signed-in person, with the live feature flag and Pay availability. */
export function useAppExperience(): ResolvedExperience & { featureEnabled: boolean; payAvailable: boolean; settled: boolean } {
  const snap = useExperienceSnapshot();
  const userId = useSignedInId();
  const { appExperienceOn, payOn, configLoaded, configKnown = configLoaded } = useNavigationChrome();
  const featureEnabled = Boolean(appExperienceOn);
  const payAvailable = Boolean(payOn);
  const resolved = resolveExperience({ account: snap.account, device: snap.device, featureEnabled, payAvailable });
  // A choice counts once it has been read. An empty one only counts when the server confirms
  // it: the phone's store can fail to open, and that is not "never chose".
  const choiceKnown = snap.loaded && snap.userId === userId && (snap.account !== null || snap.device !== "account" || snap.confirmed);
  // Classic needs nothing else. Minimal also needs a real answer about Pay: never an expired
  // or failed request, which is what used to flash Classic after a while away.
  const settled = choiceKnown && (resolved.selected === "classic" || Boolean(configKnown));
  // Until then the app keeps the style it last showed, and nothing is written over it.
  const last = settled ? null : readLastShown(userId);
  const effective = last ?? (choiceKnown && !settled ? resolved.selected : resolved.effective);
  useEffect(() => {
    if (settled) rememberShown(userId, resolved.effective);
  }, [settled, userId, resolved.effective]);
  return { ...resolved, effective, featureEnabled, payAvailable, settled };
}

/**
 * Mounted once in the signed-in area, which only exists after sign-in, MFA,
 * the app lock and account setup (see app/_layout.tsx): those always come first.
 * On an ordinary fresh launch it opens Pay for an Express person - unless a
 * deep link, notification or shortcut already chose a screen, or the person
 * has already moved off Home.
 */
export function ExperienceLaunch() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const launchKey = userId ? `${userId}:${session?.user.last_sign_in_at ?? ""}` : null;
  const path = usePathname();
  const pathRef = useRef(path);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);
  const { assistedOn } = useNavigationChrome();
  const experience = useAppExperience();
  const startedAt = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    void loadExperience(userId);
    void loadFavorites(userId);
    void loadDiscovery(userId);
    void loadPayPrompt(userId);
  }, [userId]);

  useEffect(() => {
    if (!userId || !launchKey || decidedFor === launchKey) return;
    // Wait for this person's saved choice and the server's answer on Pay, but not for long.
    if (startedAt.current?.key !== launchKey) startedAt.current = { key: launchKey, at: Date.now() };
    const started = startedAt.current.at;
    const timedOut = Date.now() - started > LAUNCH_DECISION_TIMEOUT_MS;
    if (!timedOut && !experience.settled) {
      const timer = setTimeout(() => {
        // Re-render is not guaranteed; mark the decision so nothing jumps late.
        if (decidedFor !== launchKey && Date.now() - started > LAUNCH_DECISION_TIMEOUT_MS) decidedFor = launchKey;
      }, LAUNCH_DECISION_TIMEOUT_MS + 50);
      return () => clearTimeout(timer);
    }
    decidedFor = launchKey;
    if (timedOut) return;
    const target = startDestination(
      experience.effective,
      {
        ready: true,
        explicitTarget: pendingNativeAction() ?? (explicitNavigationReceived() ? "explicit" : null),
        freshLaunch: true,
        currentPath: isHomePath(pathRef.current) ? "/" : pathRef.current,
        homePath: "/",
      },
      expressDestination(assistedOn),
    );
    if (target) router.navigate(target as never);
  }, [userId, launchKey, experience.settled, assistedOn, experience.effective]);

  return null;
}

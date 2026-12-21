import Constants from "expo-constants";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

import { config } from "@/lib/config";
import { readSync, writeSync } from "@/lib/sync-kv";
import { withTimeout } from "@/lib/with-timeout";

import { decideUpdate, parseBuild, parseUpdatePolicy, type UpdateDecision } from "./policy";

/** The newest build the person said "Later" to, so the same offer isn't repeated every launch. */
const LATER_KEY = "ol.update.later.v1";
/** Ask again when the app comes back to the front, at most this often. */
const RECHECK_MS = 30 * 60 * 1000;
const TIMEOUT_MS = 10_000;

/**
 * This binary's native build number: CFBundleVersion on iOS. On Android, expo-constants
 * leaves `platform.android` empty, so versionCode comes from the app config embedded in
 * the binary. That is exact while the app has no over-the-air updates (no expo-updates).
 */
export function currentBuild(): number | null {
  if (Platform.OS === "ios") return parseBuild(Constants.platform?.ios?.buildNumber ?? Constants.expoConfig?.ios?.buildNumber);
  if (Platform.OS === "android") return parseBuild(Constants.platform?.android?.versionCode ?? Constants.expoConfig?.android?.versionCode);
  return null;
}

/** The decision from a fresh answer, or null when there was none to read (offline, an error, junk). */
async function fetchDecision(): Promise<UpdateDecision | null> {
  const platform = Platform.OS;
  if ((platform !== "ios" && platform !== "android") || !config.apiBaseUrl) return { kind: "none" };
  try {
    const body = await withTimeout(async (signal) => {
      const res = await fetch(`${config.apiBaseUrl}/api/mobile/app-version?platform=${platform}`, { signal });
      return res.ok ? res.json() : null;
    }, TIMEOUT_MS);
    const policy = parseUpdatePolicy(body);
    return policy ? decideUpdate(policy, currentBuild(), parseBuild(readSync(LATER_KEY))) : null;
  } catch {
    return null;
  }
}

/**
 * Checks on launch and whenever the app returns to the front (at most every 30 minutes).
 * Off in development builds, whose build numbers mean nothing.
 */
export function useAppUpdate(): { decision: UpdateDecision; later: () => void } {
  const [decision, setDecision] = useState<UpdateDecision>({ kind: "none" });
  const lastCheck = useRef(0);
  const checking = useRef(false);

  const check = useCallback(async () => {
    if (__DEV__) return;
    if (checking.current || Date.now() - lastCheck.current < RECHECK_MS) return;
    checking.current = true;
    try {
      const next = await fetchDecision();
      // No answer: keep whatever is showing (a required update must not vanish offline),
      // and try again at the next foreground rather than waiting 30 minutes.
      if (!next) return;
      lastCheck.current = Date.now();
      setDecision(next);
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => sub.remove();
  }, [check]);

  const later = useCallback(() => {
    setDecision((current) => {
      if (current.kind === "optional") writeSync(LATER_KEY, String(current.latestBuild));
      return current.kind === "optional" ? { kind: "none" } : current;
    });
  }, []);

  return { decision, later };
}

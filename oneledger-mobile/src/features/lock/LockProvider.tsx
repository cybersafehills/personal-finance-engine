import * as LocalAuthentication from "expo-local-authentication";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, Platform } from "react-native";

import { getMessages } from "@/i18n/messages";
import { deviceStore } from "@/lib/device-store";
import { withTimeout } from "@/lib/with-timeout";

import { shouldLockOnLaunch, shouldLockOnResume } from "./lock-policy";

// App lock: a biometric (or device passcode) gate in front of the UI. It
// does NOT replace the OneLedger session and it does not gate background
// capture; it only stops someone holding an unlocked phone from reading
// the app.

const PREF_KEY = "lock.enabled";

type LockContextValue = {
  /** True until the stored preference has been read. */
  loading: boolean;
  startupError: string | null;
  retryStartup(): void;
  /** The device has biometrics or a passcode set up that we can use. */
  available: boolean;
  enabled: boolean;
  locked: boolean;
  /** The app is not in the foreground (cover content in the app switcher). */
  obscured: boolean;
  /** Prompts the device unlock; resolves true when it succeeds. */
  unlock(): Promise<boolean>;
  /**
   * Lifts the lock after a fresh password sign-in. A password is stronger
   * proof than the device unlock, and without this someone whose biometrics
   * stopped working could sign out and back in and still be locked out.
   */
  releaseAfterSignIn(): void;
  /** Turning on requires a successful prompt first. */
  setEnabled(next: boolean): Promise<boolean>;
};

const LockContext = createContext<LockContextValue | null>(null);

async function prompt(message: string): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: message,
    });
    return result.success;
  } catch {
    return false;
  }
}

async function detectAvailable(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    // Biometrics OR a phone passcode. Asking about biometrics alone switched the lock off
    // when Face ID was removed or not allowed, although the passcode can still unlock.
    return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return false;
  }
}

export function LockProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabledState] = useState(false);
  const [locked, setLocked] = useState(false);
  const [obscured, setObscured] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  const retryStartup = useCallback(() => {
    setLoading(true);
    setStartupError(null);
    setRestoreAttempt((attempt) => attempt + 1);
  }, []);

  const enabledRef = useRef(false);
  const backgroundedAt = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [stored, canUse] = await withTimeout(() => Promise.all([
          deviceStore.get(PREF_KEY),
          detectAvailable(),
        ]));
        if (!active) return;
        // What the person chose decides, never what the phone can do right now. With no
        // biometrics and no passcode left, the way in is a fresh password sign-in.
        const isEnabled = stored === "1";
        enabledRef.current = isEnabled;
        setAvailable(canUse);
        setEnabledState(isEnabled);
        setLocked(shouldLockOnLaunch(isEnabled));
      } catch {
        if (!active) return;
        // Unknown preferences must not silently disable a previously enabled lock.
        setLocked(true);
        setStartupError(getMessages().account.lockScreen.restoreFailed);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [restoreAttempt]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        setObscured(false);
        // A passcode or Face ID may have been added or removed in Settings meanwhile.
        void detectAvailable().then(setAvailable);
        if (
          shouldLockOnResume(
            enabledRef.current,
            backgroundedAt.current,
            Date.now(),
          )
        ) {
          setLocked(true);
        }
        backgroundedAt.current = null;
        return;
      }
      setObscured(true);
      if (state === "background" && backgroundedAt.current === null) {
        backgroundedAt.current = Date.now();
      }
    });
    return () => subscription.remove();
  }, []);

  const unlock = useCallback(async () => {
    const ok = await prompt(getMessages().account.lockScreen.promptUnlock);
    if (ok) setLocked(false);
    return ok;
  }, []);

  const releaseAfterSignIn = useCallback(() => setLocked(false), []);

  const setEnabled = useCallback(async (next: boolean) => {
    if (next) {
      if (!(await detectAvailable())) return false;
      if (!(await prompt(getMessages().account.lockScreen.promptTurnOn))) return false;
      await deviceStore.set(PREF_KEY, "1");
    } else {
      // Turning the lock off is itself protected.
      if (!(await prompt(getMessages().account.lockScreen.promptTurnOff))) return false;
      await deviceStore.remove(PREF_KEY);
    }
    enabledRef.current = next;
    setEnabledState(next);
    return true;
  }, []);

  const value = useMemo(
    () => ({
      loading,
      startupError,
      retryStartup,
      available,
      enabled,
      locked,
      obscured,
      unlock,
      releaseAfterSignIn,
      setEnabled,
    }),
    [
      loading,
      startupError,
      retryStartup,
      available,
      enabled,
      locked,
      obscured,
      unlock,
      releaseAfterSignIn,
      setEnabled,
    ],
  );

  return <LockContext.Provider value={value}>{children}</LockContext.Provider>;
}

export function useLock(): LockContextValue {
  const value = useContext(LockContext);
  if (!value) throw new Error("useLock must be used inside LockProvider");
  return value;
}

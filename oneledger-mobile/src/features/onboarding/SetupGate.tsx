import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import { applyDraftAfterSignIn } from "@/features/growth/apply";
import { setLocale } from "@/i18n";
import { withTimeout } from "@/lib/with-timeout";
import { loadSetupState, needsSetup, type SetupState } from "./service";

/** Waits before each further try while the person sees the loading screen. */
const QUICK_RETRIES_MS = [500, 1_500, 2_500];
/** Once they have been let in unread: timed re-checks, then one each time the app comes back. */
const LATER_CHECKS_MS = [10_000, 30_000, 60_000];
const READ_TIMEOUT_MS = 8_000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const readOnce = (userId: string): Promise<SetupState | null> =>
  withTimeout(() => loadSetupState(userId), READ_TIMEOUT_MS).catch(() => null);

/** A failed read says nothing about the account, so it is tried again before giving up. */
async function readSetupState(userId: string, stopped: () => boolean): Promise<SetupState | null> {
  let state = await readOnce(userId);
  for (const ms of QUICK_RETRIES_MS) {
    if (state || stopped()) break;
    await pause(ms);
    if (!stopped()) state = await readOnce(userId);
  }
  return state;
}

type Gate = {
  /** True until we know whether the questions are still open. */
  loading: boolean;
  /** The account questions come before the app. */
  needed: boolean;
  state: SetupState | null;
  /** Read it again, after the last question is saved. */
  refresh(): Promise<void>;
};

const SetupGateContext = createContext<Gate | null>(null);

/**
 * Whether a signed-in person still owes the account questions (name, country,
 * preferences). If it can't be read after a few tries they are let in, never locked
 * out, and it is checked again until it is known: "unread" is never "finished".
 */
export function SetupGateProvider({ userId, offline = false, children }: { userId: string | null; offline?: boolean; children: ReactNode }) {
  // Without a connection the answer can't come, so the person is let in at once and checked later.
  const [startedOffline] = useState(offline);
  const [state, setState] = useState<SetupState | null>(null);
  const [loading, setLoading] = useState(!!userId);

  const refresh = useCallback(async () => {
    if (!userId) return;
    // Called once setup is saved as finished, so an unread answer must not reopen it.
    setState(await readSetupState(userId, () => false));
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let foreground: { remove(): void } | undefined;
    const stop = () => { clearTimeout(timer); foreground?.remove(); timer = foreground = undefined; };

    /** Uses a known answer: the saved first-run answers go to the account, then setup opens if it is owed. */
    async function settle(userId: string, read: SetupState | null) {
      await applyDraftAfterSignIn(read, userId);
      // Saving the answers can move setup on. If this read fails, the first answer still holds.
      const next = read && read.step !== "completed" && active ? (await readOnce(userId)) ?? read : read;
      // The account's language wins once it was saved (every profile starts at 'en', so not before).
      if (active && next && next.step !== "profile" && next.locale) setLocale(next.locale);
      if (active) { setState(next); setLoading(false); }
    }

    function keepChecking(userId: string) {
      const waits = [...LATER_CHECKS_MS];
      let checking = false;
      const check = async () => {
        if (checking) return;
        checking = true;
        clearTimeout(timer);
        const read = await readOnce(userId);
        checking = false;
        if (!active) return;
        if (read) { stop(); await settle(userId, read); } else schedule();
      };
      const schedule = () => {
        const ms = waits.shift();
        if (ms !== undefined) timer = setTimeout(() => void check(), ms);
      };
      foreground = AppState.addEventListener("change", (state) => { if (state === "active") void check(); });
      schedule();
    }

    // A microtask first, so the state updates are not made synchronously inside the effect.
    void Promise.resolve().then(async () => {
      if (!active) return;
      if (!userId) { setState(null); setLoading(false); return; }
      if (startedOffline) { setLoading(false); keepChecking(userId); return; }
      setLoading(true);
      const read = await readSetupState(userId, () => !active);
      if (!active) return;
      await settle(userId, read);
      if (!read && active) keepChecking(userId);
    });
    return () => { active = false; stop(); };
  }, [userId, startedOffline]);

  const value = useMemo(() => ({ loading, needed: needsSetup(state), state, refresh }), [loading, state, refresh]);
  return <SetupGateContext.Provider value={value}>{children}</SetupGateContext.Provider>;
}

export function useSetupGate(): Gate {
  const value = useContext(SetupGateContext);
  if (!value) throw new Error("useSetupGate must be used inside SetupGateProvider");
  return value;
}

/** What the person said the account is for, when setup has been read. Null anywhere else. */
export function useOnboardingIntent(): string | null {
  return useContext(SetupGateContext)?.state?.intent ?? null;
}

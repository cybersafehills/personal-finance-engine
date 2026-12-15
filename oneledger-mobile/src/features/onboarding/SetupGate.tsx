import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { applyDraftAfterSignIn } from "@/features/growth/apply";
import { withTimeout } from "@/lib/with-timeout";
import { loadSetupState, needsSetup, type SetupState } from "./service";

/** Longest the first screen waits to learn where the person is; after that they are let in, never locked out. */
export const SETUP_READ_TIMEOUT_MS = 15_000;
const readSetup = (userId: string): Promise<SetupState | null> =>
  withTimeout(() => loadSetupState(userId), SETUP_READ_TIMEOUT_MS).catch(() => null);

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
 * preferences). If it can't be read they are let in, never locked out.
 */
export function SetupGateProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const [state, setState] = useState<SetupState | null>(null);
  const [loading, setLoading] = useState(!!userId);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setState(await readSetup(userId));
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    let active = true;
    // A microtask first, so the state updates are not made synchronously inside the effect.
    void Promise.resolve().then(async () => {
      if (!userId) {
        if (active) { setState(null); setLoading(false); }
        return;
      }
      if (active) setLoading(true);
      let next = await readSetup(userId);
      if (active) {
        await applyDraftAfterSignIn(next, userId);
        if (next && next.step !== "completed") next = (await readSetup(userId)) ?? next;
      }
      if (active) { setState(next); setLoading(false); }
    });
    return () => { active = false; };
  }, [userId]);

  const value = useMemo(() => ({ loading, needed: needsSetup(state), state, refresh }), [loading, state, refresh]);
  return <SetupGateContext.Provider value={value}>{children}</SetupGateContext.Provider>;
}

export function useSetupGate(): Gate {
  const value = useContext(SetupGateContext);
  if (!value) throw new Error("useSetupGate must be used inside SetupGateProvider");
  return value;
}

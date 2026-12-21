import * as Network from "expo-network";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";

import { useSession } from "@/features/auth/SessionProvider";
import { deviceStore } from "@/lib/device-store";

import { useMessages } from "@/i18n/messages";

import { getSpaces } from "./queries";
import { setRequestedWorkspace } from "./request-space";
import { selectWorkspace } from "./selected-space";
import { isSpaceKind, requestedWorkspaceId, resolveActiveSpace, spaceName, storageKey, type Space } from "./spaces";

type ActiveSpaceValue = {
  spaces: readonly Space[];
  active: Space | null;
  /** Changes with every switch; data hooks reload when it does. */
  activeId: string | null;
  setActive(id: string): void;
  /** After creating a Space: reload the list and switch to it. */
  activateCreated(id: string): Promise<void>;
};

const Context = createContext<ActiveSpaceValue>({
  spaces: [],
  active: null,
  activeId: null,
  setActive: () => {},
  activateCreated: async () => {},
});

/**
 * Which Space the user is viewing. The choice is remembered per user on the
 * device, validated against current memberships (a revoked Space falls back to
 * Personal), and cleared on sign-out. Failing to load the list is not fatal:
 * the saved membership list preserves the selected Space for offline reads.
 */
const NO_SPACES: readonly Space[] = [];

/** Waits between tries while no Space is known; the last one repeats. */
const RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000] as const;

type Loaded = { userId: string; spaces: readonly Space[]; active: Space | null };

export function ActiveSpaceProvider({ children }: { children: ReactNode }) {
  const { session, mfaRequired } = useSession();
  // Nothing is read before the two-step code; entering it starts the load.
  const userId = mfaRequired ? null : session?.user.id ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  // State from another user (or none) is never shown: signing out, or in as
  // someone else, reads as "no Spaces" without resetting state in an effect.
  const current = loaded && loaded.userId === userId ? loaded : null;
  const spaces = current?.spaces ?? NO_SPACES;
  const active = current?.active ?? null;

  useEffect(() => {
    if (!userId) {
      setRequestedWorkspace(null);
      return;
    }
    let cancelled = false;
    let stopRetrying: (() => void) | null = null;

    const apply = async (list: Space[], fallback: string | null) => {
      void deviceStore.set(`ol.spaces.v1.${userId}`, JSON.stringify(list)).catch(() => {});
      // Re-read in case the user switched Spaces while validation was in flight.
      const latestSelected = await deviceStore.get(storageKey(userId)).catch(() => fallback);
      if (cancelled) return;
      const next = resolveActiveSpace(list, latestSelected);
      setRequestedWorkspace(requestedWorkspaceId(next));
      setLoaded({ userId, spaces: list, active: next });
    };

    // With nothing saved, a failed first read leaves every screen without a Space. A new user would
    // be stuck there until they restarted the app, so keep asking until the server answers. An empty
    // list is an answer and is not retried.
    const retryUntilLoaded = () => {
      let tries = 0;
      let reading = false;
      let done = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const schedule = () => {
        timer = setTimeout(() => void attempt(), RETRY_DELAYS_MS[Math.min(tries, RETRY_DELAYS_MS.length - 1)]);
        tries += 1;
      };
      const attempt = async () => {
        if (done || reading) return;
        reading = true;
        clearTimeout(timer);
        const list = await getSpaces().catch(() => null);
        reading = false;
        if (done) return;
        if (!list) return schedule();
        stop();
        await apply(list, null);
      };
      const app = AppState.addEventListener("change", (state) => {
        if (state === "active") void attempt();
      });
      const network = Network.addNetworkStateListener((state) => {
        if (state.isConnected) void attempt();
      });
      const stop = () => {
        done = true;
        clearTimeout(timer);
        app.remove();
        network.remove();
      };
      schedule();
      return stop;
    };

    (async () => {
      // Begin validation immediately; restore only this user's saved scope while
      // it runs. RLS remains the online authorization boundary.
      const remote = getSpaces().then(list => ({ list })).catch(() => null);
      const [saved, selected] = await Promise.all([
        deviceStore.get(`ol.spaces.v1.${userId}`),
        deviceStore.get(storageKey(userId)),
      ]).catch(() => [null, null]);
      if (cancelled) return;
      let cached: Space[] = [];
      try {
        const parsed: unknown = saved ? JSON.parse(saved) : [];
        if (Array.isArray(parsed)) cached = parsed.filter((s): s is Space => !!s && typeof s.id === "string" && typeof s.name === "string" && isSpaceKind(s.kind) && typeof s.role === "string");
      } catch { /* Ignore corrupt local metadata. */ }
      if (cached.length) {
        const next = resolveActiveSpace(cached, selected);
        setRequestedWorkspace(requestedWorkspaceId(next));
        setLoaded({ userId, spaces: cached, active: next });
      }
      const result = await remote;
      if (cancelled) return;
      if (result) {
        await apply(result.list, selected);
      } else if (!cached.length) {
        setRequestedWorkspace(null);
        setLoaded({ userId, spaces: [], active: null });
        stopRetrying = retryUntilLoaded();
      }
    })();
    return () => {
      cancelled = true;
      stopRetrying?.();
    };
  }, [userId]);

  const setActive = useCallback(
    (id: string) => {
      const next = spaces.find((s) => s.id === id);
      if (!next || !userId) return;
      void deviceStore.set(storageKey(userId), id);
      // Before state, so the reload that follows already names the new Space.
      setRequestedWorkspace(requestedWorkspaceId(next));
      setLoaded({ userId, spaces, active: next });
    },
    [spaces, userId],
  );

  const activateCreated = useCallback(
    async (id: string) => {
      if (!userId) return;
      // The new Space is not in the list yet: read it, then switch to it. If
      // the read fails the Space still exists; it shows up on the next load.
      try {
        const list = await getSpaces();
        const next = list.find((s) => s.id === id) ?? resolveActiveSpace(list, null);
        void deviceStore.set(storageKey(userId), next?.id ?? id);
        setRequestedWorkspace(requestedWorkspaceId(next));
        setLoaded({ userId, spaces: list, active: next });
      } catch {
        // Keep the current Space; nothing was lost.
      }
    },
    [userId],
  );

  // Publish the explicit selection for modules that read it outside React (goals, budgets,
  // pay accounts, requests). A layout effect so it is set before any child screen starts loading.
  const selectedId = active?.id ?? null;
  useLayoutEffect(() => {
    selectWorkspace(selectedId);
    return () => selectWorkspace(null);
  }, [selectedId]);

  // Screens get the names in the chosen language; what is saved and compared stays as stored.
  const words = useMessages();
  const value = useMemo(() => {
    void words;
    const named = (s: Space): Space => {
      const name = spaceName(s);
      return name === s.name ? s : { ...s, name };
    };
    return { spaces: spaces.map(named), active: active && named(active), activeId: active?.id ?? null, setActive, activateCreated };
  }, [spaces, active, setActive, activateCreated, words]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useActiveSpace(): ActiveSpaceValue {
  return useContext(Context);
}

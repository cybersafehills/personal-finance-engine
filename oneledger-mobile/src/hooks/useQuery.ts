import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { subscribeRuntime } from "@/offline/runtime";
import { queryCacheKey, readQueryCache, scopeQueryCache, writeQueryCache } from "./query-cache";
import { getMessages } from "@/i18n/messages";

export type QueryState<T> = {
  data: T | null; loading: boolean; refreshing: boolean; error: string | null; refresh(): void;
};

/** Keeps refresh results within their originating Space and ignores stale responses. */
export function useQuery<T>(rawLoad: () => Promise<T>, optionsOrKey: { refreshIntervalMs?: number; cacheKey?: string } | string = {}): QueryState<T> {
  // A string is a query key (used by screens that pass an inline loader): the loader is read through a
  // ref so a new function each render does not refetch; a changed key does.
  const queryKey = typeof optionsOrKey === "string" ? optionsOrKey : null;
  const options = typeof optionsOrKey === "string" ? {} : optionsOrKey;
  const loadRef = useRef(rawLoad);
  useLayoutEffect(() => { loadRef.current = rawLoad; });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const keyedLoad = useCallback(() => loadRef.current(), [queryKey]);
  const load = queryKey === null ? rawLoad : keyedLoad;
  const { activeId } = useActiveSpace();
  const userId = useSessionUserId();
  // Opt-in stale-while-revalidate: `cacheKey` (or a string query key) names the answer; it is
  // scoped to the user and Space, so nothing can show under another account or Space.
  const cacheName = queryKey ?? options.cacheKey ?? null;
  const scopeKey = cacheName ? queryCacheKey(userId, activeId, cacheName) : null;
  const cached = scopeKey ? readQueryCache(scopeKey) : null;
  useEffect(() => { scopeQueryCache(userId, activeId); }, [userId, activeId]);
  const [snapshot, setSnapshot] = useState<{ space: string | null; key: string | null; value: T } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failure, setFailure] = useState<{ space: string | null; message: string } | null>(null);
  const requestId = useRef(0);
  const inFlight = useRef<{ load: typeof load; space: string | null; id: number; promise: Promise<void>; rerun: boolean } | null>(null);
  const run = useCallback(function execute(userInitiated: boolean, changed = false): Promise<void> {
    if (userInitiated) setRefreshing(true);
    const previous = inFlight.current;
    if (previous && previous.id === requestId.current && previous.load === load && previous.space === activeId) {
      // One trailing read catches writes committed during an ongoing read.
      previous.rerun ||= changed || userInitiated;
      return previous.promise;
    }
    const id = ++requestId.current;
    const job = { load, space: activeId, id, promise: Promise.resolve(), rerun: false };
    inFlight.current = job;
    job.promise = (async () => {
      try {
        const next = await load();
        if (id !== requestId.current) return;
        if (scopeKey) writeQueryCache(scopeKey, next);
        setSnapshot({ space: activeId, key: scopeKey, value: next });
        setFailure(null);
      } catch {
        if (id !== requestId.current) return;
        setFailure({ space: activeId, message: getMessages().account.query.loadFailed });
      } finally {
        if (inFlight.current === job) inFlight.current = null;
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
          if (job.rerun) void execute(false);
        }
      }
    })();
    return job.promise;
  }, [load, activeId, scopeKey]);
  const interval = options.refreshIntervalMs;
  const invalidateRequests = useCallback(() => { requestId.current++; }, []);
  const focused = useIsFocused();
  // Read the current focus state on cold start as well as on later transitions.
  // A screen restored already focused must not wait for a navigation event.
  useEffect(() => {
    if (!focused) return;
    let active = true;
    void Promise.resolve().then(() => { if (active) return run(false); });
    const unsubscribe = subscribeRuntime(() => void run(false, true));
    const app = AppState.addEventListener("change", (state) => { if (state === "active") void run(false); });
    const timer = interval ? setInterval(() => void run(false), interval) : undefined;
    return () => { active = false; invalidateRequests(); unsubscribe(); app.remove(); if (timer) clearInterval(timer); };
  }, [focused, run, interval, invalidateRequests]);
  const matches = snapshot?.space === activeId && snapshot.key === scopeKey;
  const data = matches ? snapshot.value : cached ? (cached.value as T) : null;
  const error = failure?.space === activeId ? failure.message : null;
  const refresh = useCallback(() => { void run(true); }, [run]);
  // With a remembered answer on screen the refresh is quiet: nothing is "loading".
  const showing = !matches && cached !== null;
  return { data, loading: !showing && (loading || (!matches && !error)), refreshing, error, refresh };
}

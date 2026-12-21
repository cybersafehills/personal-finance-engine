import { useCallback, useEffect, useSyncExternalStore } from "react";

import { fetchMoreFlags } from "@/api/mobile-api";
import { setFoldAllowedByServer } from "@/components/brand/flags";
import { useQuery } from "@/hooks/useQuery";
import { deviceStore } from "@/lib/device-store";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";

import type { MoreFlags } from "./groups";

// More and Settings hide features the server says are off, and show dark-by-default ones
// (Bills, Payment activity...) only once it says they are on. Reading that answer fresh on
// every visit made those rows pop in a few seconds after the page drew. So the last answer
// for each Space is kept in memory and on this phone: a screen draws with it at once, and
// the fresh answer replaces it quietly. It is only a display hint; the server still decides
// what a tap can do.

const KEY = "ol.more-flags.v1";
let bySpace: Record<string, MoreFlags> = {};
let hydration: Promise<void> | null = null;
let hydratedDone = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * Reads the remembered flags from this phone. Safe to call many times: everyone gets the
 * same promise. The root layout calls it at launch, while the session is still starting, so
 * by the time More or Settings first draws the answer is already in memory.
 */
export function hydrateMoreFlags(): Promise<void> {
  hydration ??= (async () => {
    try {
      const raw = await deviceStore.get(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") bySpace = { ...parsed, ...bySpace };
      }
    } catch {
      // Unreadable: the first fresh answer fills it.
    }
    hydratedDone = true;
    emit();
  })();
  return hydration;
}

export function rememberMoreFlags(space: string | null, flags: MoreFlags | null): void {
  if (!space || !flags) return;
  if (JSON.stringify(bySpace[space]) === JSON.stringify(flags)) return;
  bySpace = { ...bySpace, [space]: flags };
  emit();
  void deviceStore.set(KEY, JSON.stringify(bySpace)).catch(() => {});
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/**
 * The flags for this Space and whether the answer is settled. `ready` is false only while
 * nothing is known yet (nothing remembered, and the first read has neither answered nor failed):
 * screens draw a same-size placeholder then, instead of letting rows pop in one by one.
 */
export function useMoreFlagsState(): { flags: MoreFlags | null; ready: boolean } {
  const { activeId } = useActiveSpace();
  const load = useCallback(() => fetchMoreFlags(), []);
  const { data: fresh, loading } = useQuery(load);
  useEffect(() => { void hydrateMoreFlags(); }, []);
  useEffect(() => { rememberMoreFlags(activeId, fresh); }, [activeId, fresh]);
  const stored = useSyncExternalStore(subscribe, () => (activeId ? bySpace[activeId] : undefined) ?? null, () => null);
  const done = useSyncExternalStore(subscribe, () => hydratedDone, () => false);
  const flags = fresh ?? stored;
  // An older server says nothing about Fold: leave it on.
  useEffect(() => { if (flags) setFoldAllowedByServer(flags.fold !== false); }, [flags]);
  return { flags, ready: flags !== null || (done && !loading) };
}

/** The remembered flags for this Space, replaced as soon as a fresh answer arrives; null only before anything is known. */
export function useMoreFlags(): MoreFlags | null {
  return useMoreFlagsState().flags;
}

/** Keeps the remembered flags warm from the app shell, so even the first visit to More has them. */
export function useWarmMoreFlags(): void {
  useMoreFlags();
}

/** For tests. */
export function resetMoreFlagsCache(): void {
  bySpace = {};
  hydration = null;
  hydratedDone = false;
}

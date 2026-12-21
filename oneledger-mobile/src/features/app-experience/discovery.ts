import { useSyncExternalStore } from "react";

import { supabase } from "@/api/supabase";
import { deviceStore } from "@/lib/device-store";

import {
  APP_EXPERIENCE_DISCOVERY,
  nextDiscoveryRecord,
  parseDiscoveryState,
  type DiscoveryRecord,
  type DiscoveryState,
  type DiscoverySurface,
} from "../../../../web/shared/app-experience";

// The App Experience announcement's state for the signed-in person: read from
// public.user_feature_discovery (their own row, under RLS) so a dismissal on one
// device holds on every device, with a per-user copy on this phone so an
// offline launch never shows a prompt that was already answered. The shared
// policy (web/shared/app-experience.ts) decides when anything may show.

const KEY = APP_EXPERIENCE_DISCOVERY.key;
export const discoveryCacheKey = (userId: string) => `ol.discovery.${KEY}.v1.${userId}`;

type SurfaceDecision = "shown" | "hidden";
type State = {
  userId: string | null;
  record: DiscoveryRecord | null;
  loaded: boolean;
  /** Decided once per app session per surface, so recording "presented" never hides a card being read. */
  decisions: Partial<Record<DiscoverySurface, SurfaceDecision>>;
};
let state: State = { userId: null, record: null, loaded: false, decisions: {} };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function parseRecord(raw: unknown): DiscoveryRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const st = parseDiscoveryState(r.state);
  if (!st) return null;
  const version = Number(r.version);
  const shownCount = Number(r.shownCount ?? r.shown_count);
  const updatedAt = typeof (r.updatedAt ?? r.updated_at) === "string" ? String(r.updatedAt ?? r.updated_at) : new Date(0).toISOString();
  const first = r.firstShownAt ?? r.created_at;
  return {
    state: st,
    version: Number.isInteger(version) && version > 0 ? version : 1,
    shownCount: Number.isInteger(shownCount) && shownCount >= 0 ? shownCount : 0,
    updatedAt,
    ...(typeof first === "string" ? { firstShownAt: first } : {}),
  };
}

/** Of two records, the one that should stand: a final answer beats anything, else the newer. */
export function laterRecord(a: DiscoveryRecord | null, b: DiscoveryRecord | null): DiscoveryRecord | null {
  if (!a || !b) return a ?? b;
  const final = (r: DiscoveryRecord) => r.state === "dismissed" || r.state === "completed";
  if (final(a) !== final(b)) return final(a) ? a : b;
  return Date.parse(a.updatedAt) >= Date.parse(b.updatedAt) ? a : b;
}

export async function loadDiscovery(userId: string | null): Promise<void> {
  if (!userId) {
    state = { userId: null, record: null, loaded: false, decisions: {} };
    emit();
    return;
  }
  if (state.userId !== userId) {
    state = { userId, record: null, loaded: false, decisions: {} };
    emit();
  }
  let local: DiscoveryRecord | null = null;
  try {
    const raw = await deviceStore.get(discoveryCacheKey(userId));
    local = raw ? parseRecord(JSON.parse(raw)) : null;
  } catch {
    local = null;
  }
  let remote: DiscoveryRecord | null = null;
  let remoteKnown = false;
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("user_feature_discovery")
        .select("state, version, shown_count, updated_at")
        .eq("user_id", userId)
        .eq("feature_key", KEY)
        .maybeSingle();
      if (!error) {
        remote = parseRecord(data);
        remoteKnown = true;
      }
    } catch {
      // Offline: the copy on this phone decides.
    }
  }
  if (state.userId !== userId) return;
  // Unknown remote and nothing local: treat as "not loaded" so nothing shows offline on a fresh install.
  state = { ...state, userId, record: laterRecord(local, remote), loaded: remoteKnown || local !== null };
  emit();
}

export async function recordDiscovery(userId: string, event: DiscoveryState): Promise<void> {
  const record = nextDiscoveryRecord(state.userId === userId ? state.record : null, event, new Date().toISOString());
  state = { ...state, userId, record, loaded: true };
  emit();
  await deviceStore.set(discoveryCacheKey(userId), JSON.stringify(record)).catch(() => {});
  if (!supabase) return;
  try {
    await supabase.from("user_feature_discovery").upsert(
      { user_id: userId, feature_key: KEY, state: record.state, version: record.version, shown_count: record.shownCount },
      { onConflict: "user_id,feature_key" },
    );
  } catch {
    // The phone's copy already holds the answer; the next load reconciles.
  }
}

/** Fix a surface's visibility for this session; the first decision stands. Records "presented" when shown. */
export function decideDiscovery(userId: string, surface: DiscoverySurface, eligible: boolean): void {
  if (state.userId !== userId || state.decisions[surface]) return;
  state = { ...state, decisions: { ...state.decisions, [surface]: eligible ? "shown" : "hidden" } };
  emit();
  if (eligible) void recordDiscovery(userId, "presented");
}

/** Hide a surface for the rest of the session (after an answer). */
export function hideDiscovery(surface: DiscoverySurface): void {
  state = { ...state, decisions: { ...state.decisions, [surface]: "hidden" } };
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export function useDiscovery(): State {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export function resetDiscoveryForTests(): void {
  state = { userId: null, record: null, loaded: false, decisions: {} };
  listeners.clear();
}

import { useSyncExternalStore } from "react";

import { supabase } from "@/api/supabase";
import { deviceStore } from "@/lib/device-store";

import { nextDiscoveryRecord, PAY_PROMPT, type DiscoveryRecord, type DiscoveryState } from "../../../../web/shared/app-experience";
import { laterRecord, parseRecord } from "./discovery";

// The Pay suggestion's state for the signed-in person ("Want OneLedger to open
// on Pay?", shown now and then when they open Pay). Same storage as the App
// Experience announcement - their own row in public.user_feature_discovery,
// under its own key, plus a per-user copy on this phone - so "No thanks" holds
// on every device and an offline launch never re-asks. The row's created_at is
// the first showing, which starts the one-month window. The policy itself is
// payPromptEligible in web/shared/app-experience.ts.

const KEY = PAY_PROMPT.key;
export const payPromptCacheKey = (userId: string) => `ol.discovery.${KEY}.v1.${userId}`;

type State = {
  userId: string | null;
  record: DiscoveryRecord | null;
  loaded: boolean;
  /** Decided once per app session, so it never pops up twice in one session. */
  decision: "shown" | "hidden" | null;
};
const EMPTY: State = { userId: null, record: null, loaded: false, decision: null };
let state: State = EMPTY;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function loadPayPrompt(userId: string | null): Promise<void> {
  if (!userId) {
    state = EMPTY;
    emit();
    return;
  }
  if (state.userId !== userId) {
    state = { ...EMPTY, userId };
    emit();
  }
  let local: DiscoveryRecord | null = null;
  try {
    const raw = await deviceStore.get(payPromptCacheKey(userId));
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
        .select("state, version, shown_count, updated_at, created_at")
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
  const record = laterRecord(local, remote);
  // Keep the earliest known first showing, whichever copy has it.
  const first = [local?.firstShownAt, remote?.firstShownAt].filter(Boolean).sort()[0];
  state = { ...state, record: record && first ? { ...record, firstShownAt: first } : record, loaded: remoteKnown || local !== null };
  emit();
}

export async function recordPayPrompt(userId: string, event: DiscoveryState): Promise<void> {
  const record = nextDiscoveryRecord(state.userId === userId ? state.record : null, event, new Date().toISOString(), PAY_PROMPT.version);
  state = { ...state, userId, record, loaded: true };
  emit();
  await deviceStore.set(payPromptCacheKey(userId), JSON.stringify(record)).catch(() => {});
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

/** Fix this session's decision; the first one stands. Records "presented" when shown. */
export function decidePayPrompt(userId: string, eligible: boolean): void {
  if (state.userId !== userId || state.decision) return;
  state = { ...state, decision: eligible ? "shown" : "hidden" };
  emit();
  if (eligible) void recordPayPrompt(userId, "presented");
}

/** Hide it for the rest of this session (after an answer). */
export function hidePayPrompt(): void {
  state = { ...state, decision: "hidden" };
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export function usePayPrompt(): State {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export function resetPayPromptForTests(): void {
  state = EMPTY;
  listeners.clear();
}

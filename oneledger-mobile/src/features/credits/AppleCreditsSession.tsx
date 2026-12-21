import { useEffect, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { nativeStore } from "../plan/apple-store";
import { createCreditPackStore, type CreditPackStore, type PackNativeStore } from "./apple-credits";

// Connects App Store credit packs for the signed-in person (iOS only). Mounted per user next to
// AppleStoreSession, so a purchase left unfinished by a crash or a lost connection is re-sent at
// start and whenever the app returns. Renders nothing.

let current: { userId: string; store: CreditPackStore } | null = null;
const watchers = new Set<() => void>();
const announce = () => watchers.forEach((w) => w());

export function AppleCreditsSession({ userId }: { userId: string }) {
  useEffect(() => {
    const native = nativeStore() as (PackNativeStore & ReturnType<typeof nativeStore>) | null;
    if (!native) return;
    const store = createCreditPackStore(native, userId);
    current = { userId, store };
    announce();
    const listener = native.addListener("onTransaction", (t) => { void store.onTransaction(t); });
    const wake = () => { void store.refresh().then(() => store.processUnfinished()).catch(() => {}); };
    wake();
    const state = AppState.addEventListener("change", (next) => { if (next === "active") wake(); });
    return () => { listener.remove(); state.remove(); if (current?.store === store) current = null; announce(); };
  }, [userId]);
  return null;
}

/** The signed-in person's credit pack store, or null (not iOS, or not signed in). */
export function useCreditPackStore(): CreditPackStore | null {
  return useSyncExternalStore((cb) => { watchers.add(cb); return () => { watchers.delete(cb); }; }, () => current?.store ?? null);
}

/** Packs for sale, re-read whenever the store changes. */
export function usePacks(store: CreditPackStore | null) {
  const [, bump] = useState(0);
  useEffect(() => (store ? store.subscribe(() => bump((n) => n + 1)) : undefined), [store]);
  return store?.packs() ?? [];
}

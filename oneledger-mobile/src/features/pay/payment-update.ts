import { router } from "expo-router";
import { useCallback, useSyncExternalStore } from "react";

import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";

// Once the dialer has opened, there is nothing left to do on the payment's own screen: the
// app goes Home, and Home shows where that payment stands (PaymentUpdateCard). Only the
// latest one is kept, in memory, and only for the person and Space it was made in.

export type PaymentUpdate = {
  /** The payment to follow; null when OneLedger has no record to follow (eKash, a typed code). */
  intentId: string | null;
  userId: string | null;
  spaceId: string | null;
  /** It has a result: Home stops asking the server. */
  settled?: boolean;
  /** Money sent: when the note closes by itself. */
  closesAt?: number;
};

/** How long Home keeps saying the money was sent. */
export const SENT_SHOWN_MS = 30_000;

let current: PaymentUpdate | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: PaymentUpdate | null) {
  clearTimeout(closing);
  current = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function clearPaymentUpdate() {
  set(null);
}
/**
 * The payment has a result. A sent one starts its 30 seconds, counted here rather than in the
 * card, so a change of tab or of Classic / Minimal neither stops nor restarts them. A failed one
 * stays until it is closed. True the first time only.
 */
export function settlePaymentUpdate(intentId: string, sent: boolean): boolean {
  if (current?.intentId !== intentId || current.settled) return false;
  set({ ...current, settled: true, ...(sent ? { closesAt: Date.now() + SENT_SHOWN_MS } : {}) });
  if (sent) closing = setTimeout(clearPaymentUpdate, SENT_SHOWN_MS);
  return true;
}

/** The latest payment to show on Home, if it belongs to this person and Space. */
export function usePaymentUpdate(): PaymentUpdate | null {
  const update = useSyncExternalStore(subscribe, () => current, () => null);
  const userId = useSessionUserId();
  const { activeId } = useActiveSpace();
  return update && update.userId === userId && update.spaceId === activeId ? update : null;
}

/** Call only after the dialer opened: goes Home, where the payment is followed. */
export function useFinishAtHome(): (intentId: string | null) => void {
  const userId = useSessionUserId();
  const { activeId } = useActiveSpace();
  return useCallback((intentId) => {
    set({ intentId, userId, spaceId: activeId });
    router.dismissTo("/");
  }, [userId, activeId]);
}

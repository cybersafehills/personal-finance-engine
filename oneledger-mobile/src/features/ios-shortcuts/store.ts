import { forgetQuery } from "@/hooks/query-cache";
import { config } from "@/lib/config";
import { deviceStore } from "@/lib/device-store";

// Remembers which server-side device credential belongs to THIS iPhone's
// Shortcut, so the app can show its health later and reopen the guide where
// the user left off. The id is not a secret (the Shortcut holds the secret
// itself and the app never sees it); it is kept in the device store anyway.

const KEY = "oneledger.ios.deviceCredentialId";

/** The remembered answer to "is this iPhone set up?". Every change below makes it wrong, so it is dropped. */
export const TRACKING_DEVICE_KEY = "ios-tracking-device";

export async function saveIosDeviceCredentialId(id: string): Promise<void> {
  try {
    await deviceStore.set(KEY, id);
  } catch {
    // Not remembered: the guide simply starts from the top next time.
  }
  forgetQuery(TRACKING_DEVICE_KEY);
}

export async function loadIosDeviceCredentialId(strict = false): Promise<string | null> {
  try {
    return await deviceStore.get(KEY);
  } catch (error) {
    if (strict) throw error;
    return null;
  }
}

export async function clearIosDeviceCredentialId(): Promise<void> {
  try {
    await deviceStore.remove(KEY);
  } catch {
    // Nothing to clear.
  }
  forgetQuery(TRACKING_DEVICE_KEY);
}

// The connection for which the person said the automation is on, so setup
// reopens on "You're all set" and not on the last step.
const DONE_KEY = "oneledger.ios.setupDoneFor";

const doneListeners = new Set<() => void>();
/** Told when the person finishes the last step, so onboarding can go on from there. */
export function onIosSetupDone(listener: () => void): () => void {
  doneListeners.add(listener);
  return () => { doneListeners.delete(listener); };
}

export async function saveIosSetupDone(id: string): Promise<void> {
  try {
    await deviceStore.set(DONE_KEY, id);
  } catch {
    // Not remembered: the guide reopens on the last step.
  }
  forgetQuery(TRACKING_DEVICE_KEY);
  doneListeners.forEach((listener) => listener());
}

export async function loadIosSetupDone(): Promise<string | null> {
  try {
    return await deviceStore.get(DONE_KEY);
  } catch {
    return null;
  }
}

// The check that is under way. iOS can close OneLedger while Shortcuts is in
// front; with this, setup reopens on the same check instead of at step 1. Only
// the session id is kept, never its one-time code.
const CHECK_KEY = "oneledger.ios.pendingCheck";

export type PendingCheck = { sessionId: string; expiresAtIso: string };

export async function savePendingCheck(check: PendingCheck): Promise<void> {
  try {
    await deviceStore.set(CHECK_KEY, JSON.stringify(check));
  } catch {
    // Not remembered: only matters if iOS closes the app during the check.
  }
}

export async function loadPendingCheck(): Promise<PendingCheck | null> {
  try {
    const value = JSON.parse((await deviceStore.get(CHECK_KEY)) ?? "null") as Partial<PendingCheck> | null;
    return typeof value?.sessionId === "string" && typeof value.expiresAtIso === "string"
      ? { sessionId: value.sessionId, expiresAtIso: value.expiresAtIso }
      : null;
  } catch {
    return null;
  }
}

export async function clearPendingCheck(): Promise<void> {
  try {
    await deviceStore.remove(CHECK_KEY);
  } catch {
    // It expires on its own.
  }
}

// Who agreed to message text being sent to OneLedger. Asked before the first
// setup step, and again for another account on this iPhone.
// Shortcut 3.3.0 also sends who a message came from, so it is asked afresh.
const AGREED_KEY = config.shortcutAsksAndSendsSender ? "oneledger.ios.trackingAgreedBy.sender" : "oneledger.ios.trackingAgreedBy";

export async function saveTrackingAgreed(userId: string | null): Promise<void> {
  try {
    if (userId) await deviceStore.set(AGREED_KEY, userId);
  } catch {
    // Not remembered: it is asked again next time.
  }
}

export async function loadTrackingAgreed(userId: string | null): Promise<boolean> {
  try {
    return !!userId && (await deviceStore.get(AGREED_KEY)) === userId;
  } catch {
    return false;
  }
}

export async function clearTrackingAgreed(): Promise<void> {
  try {
    await deviceStore.remove(AGREED_KEY);
  } catch {
    // Nothing to clear.
  }
}

import { getMessages } from "@/i18n/messages";
import { useSyncExternalStore } from "react";

import { supabase } from "@/api/supabase";
import { deviceStore } from "@/lib/device-store";

import {
  parseAppExperience,
  parseDeviceSetting,
  type AppExperience,
  type DeviceExperienceSetting,
} from "../../../../web/shared/app-experience";

// App Experience preference on the phone (docs/app-experiences/03_TECHNICAL_ARCHITECTURE.md).
//
//  - account: profiles.app_experience, read under RLS and written through the
//    server-stamped set_app_experience() RPC, so the same choice follows the
//    person to every device they sign in on.
//  - device:  an optional "on this phone" override, kept only on this phone.
//
// Both are cached per user in the phone's secure store so an offline launch
// opens where it did last time. Keys carry the user id: switching accounts on a
// shared phone never reads another person's choice. Only the two words
// "classic" / "express" (or "account") are ever stored - never a route.

export type ExperienceSnapshot = {
  userId: string | null;
  /** null = never chosen (Classic). */
  account: AppExperience | null;
  device: DeviceExperienceSetting;
  /** The locally cached values have been read for this user. */
  loaded: boolean;
  /** The server has answered for this user, so a null `account` really means "never chosen". */
  confirmed: boolean;
  /** A save is in flight / failed (for honest Settings feedback). */
  saving: boolean;
  error: string | null;
};

const EMPTY: ExperienceSnapshot = { userId: null, account: null, device: "account", loaded: false, confirmed: false, saving: false, error: null };

let snapshot: ExperienceSnapshot = EMPTY;
const listeners = new Set<() => void>();
// Counts the choices made in the app. Something read before a choice is older than it, so it
// is dropped: a slow read used to be able to switch the app back to the style just left.
let choices = 0;
const set = (next: Partial<ExperienceSnapshot>) => {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((l) => l());
};

export const accountKey = (userId: string) => `ol.app-experience.account.v1.${userId}`;
export const deviceKey = (userId: string) => `ol.app-experience.device.v1.${userId}`;

/** Read this user's cached choice, then refresh the account value from the server. Safe to call repeatedly. */
export async function loadExperience(userId: string | null): Promise<void> {
  if (!userId) {
    snapshot = EMPTY;
    listeners.forEach((l) => l());
    return;
  }
  if (snapshot.userId !== userId) set({ ...EMPTY, userId });
  const before = choices;
  try {
    const [account, device] = await Promise.all([deviceStore.get(accountKey(userId)), deviceStore.get(deviceKey(userId))]);
    if (snapshot.userId !== userId) return;
    if (choices !== before) set({ loaded: true });
    else set({ account: parseAppExperience(account), device: parseDeviceSetting(device), loaded: true });
  } catch {
    if (snapshot.userId === userId) set({ loaded: true });
  }
  await refreshAccountExperience(userId);
}

/** The server's value wins over the cache (another device may have changed it). Offline: keep the cache. */
export async function refreshAccountExperience(userId: string): Promise<void> {
  if (!supabase) return;
  const before = choices;
  try {
    const { data, error } = await supabase.from("profiles").select("app_experience").eq("id", userId).single();
    if (error || !data || snapshot.userId !== userId || snapshot.saving || choices !== before) return;
    const account = parseAppExperience((data as { app_experience?: unknown }).app_experience);
    if (account === snapshot.account) {
      if (!snapshot.confirmed) set({ confirmed: true });
      return;
    }
    set({ account, confirmed: true });
    await (account ? deviceStore.set(accountKey(userId), account) : deviceStore.remove(accountKey(userId)));
  } catch {
    // Offline or an older server without the column: the cached value stands.
  }
}

/** Save the account-wide choice. Optimistic, rolled back with a message if the server refuses. */
export async function saveAccountExperience(userId: string, next: AppExperience): Promise<boolean> {
  const previous = snapshot.account;
  choices++;
  set({ account: next, saving: true, error: null });
  try {
    if (!supabase) throw new Error("not connected");
    const { error } = await supabase.rpc("set_app_experience", { p_experience: next });
    if (error) throw error;
    if (snapshot.userId === userId) {
      set({ saving: false });
      await deviceStore.set(accountKey(userId), next).catch(() => {});
    }
    return true;
  } catch {
    if (snapshot.userId === userId) {
      set({ account: previous, saving: false, error: getMessages().insights.experienceScreen.saveFailed });
    }
    return false;
  }
}

/** Set or clear ("account") this phone's override. Kept on this phone only. */
export async function saveDeviceExperience(userId: string, next: DeviceExperienceSetting): Promise<boolean> {
  const previous = snapshot.device;
  choices++;
  set({ device: next, error: null });
  try {
    await (next === "account" ? deviceStore.remove(deviceKey(userId)) : deviceStore.set(deviceKey(userId), next));
    return true;
  } catch {
    if (snapshot.userId === userId) set({ device: previous, error: getMessages().insights.experienceScreen.deviceFailed });
    return false;
  }
}

export function getExperienceSnapshot(): ExperienceSnapshot {
  return snapshot;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useExperienceSnapshot(): ExperienceSnapshot {
  return useSyncExternalStore(subscribe, getExperienceSnapshot, () => EMPTY);
}

/** Test-only reset. */
export function resetExperienceStoreForTests(): void {
  snapshot = EMPTY;
  listeners.clear();
}

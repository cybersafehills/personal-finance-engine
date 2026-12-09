import { useEffect, useSyncExternalStore } from "react";

import { useReduceMotion } from "@/components/brand/useReduceMotion";
import { deviceStore } from "@/lib/device-store";

// This phone's motion preferences. A tiny external store rather than a
// provider, so a component works wherever it is rendered. The phone's own
// "reduce motion" setting always wins: the app can only ask for less movement.

export type MotionPreferences = {
  reduceMotion: boolean;
  haptics: boolean;
  celebrations: boolean;
};

export const MOTION_PREFERENCES_KEY = "ol.motion-preferences.v1";
const DEFAULTS: MotionPreferences = { reduceMotion: false, haptics: true, celebrations: true };

let current = DEFAULTS;
let loaded = false;
let touched = false;
const listeners = new Set<() => void>();

const emit = (next: MotionPreferences) => {
  current = next;
  listeners.forEach((listener) => listener());
};

export function parsePreferences(raw: string | null | undefined): MotionPreferences {
  if (!raw) return DEFAULTS;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof MotionPreferences, unknown>>;
    const pick = (key: keyof MotionPreferences) => (typeof value?.[key] === "boolean" ? (value[key] as boolean) : DEFAULTS[key]);
    return { reduceMotion: pick("reduceMotion"), haptics: pick("haptics"), celebrations: pick("celebrations") };
  } catch {
    return DEFAULTS;
  }
}

export async function loadMotionPreferences(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const stored = parsePreferences(await deviceStore.get(MOTION_PREFERENCES_KEY));
    // A choice made while this was loading is newer than the stored one.
    if (!touched) emit(stored);
  } catch {
    // Unreadable storage: the defaults stand.
  }
}

export function setMotionPreference<K extends keyof MotionPreferences>(key: K, value: MotionPreferences[K]): void {
  touched = true;
  emit({ ...current, [key]: value });
  void Promise.resolve(deviceStore.set(MOTION_PREFERENCES_KEY, JSON.stringify(current))).catch(() => {});
}

export const getMotionPreferences = () => current;

export function resetMotionPreferencesForTests(): void {
  current = DEFAULTS;
  loaded = false;
  touched = false;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useMotionPreferences(): MotionPreferences {
  useEffect(() => {
    void loadMotionPreferences();
  }, []);
  return useSyncExternalStore(subscribe, getMotionPreferences, getMotionPreferences);
}

/** True when movement should be removed: the phone's setting, or this app's. */
export function useMotionReduced(): boolean {
  const system = useReduceMotion();
  const { reduceMotion } = useMotionPreferences();
  return system || reduceMotion;
}

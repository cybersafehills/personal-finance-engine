import { useEffect, useSyncExternalStore } from "react";

import { deviceStore } from "@/lib/device-store";

// What holding the header's theme button does. A tap always cycles Automatic, Light and
// Dark; holding it for THEME_HOLD_MS switches between Classic and Minimal, unless the
// person turns that off in Settings > Button shortcuts. Kept on this phone, like the Pay
// button's hold, because it is about this device's thumb, not the account.

const KEY = "ol.theme-hold.v1";

/** Long enough that an ordinary tap, or a slow one, never changes the whole app. */
export const THEME_HOLD_MS = 1500;

export type ThemeHoldPrefs = { switchStyle: boolean };
export const DEFAULT_THEME_HOLD: ThemeHoldPrefs = { switchStyle: true };

let prefs: ThemeHoldPrefs = DEFAULT_THEME_HOLD;
let loaded = false;
const listeners = new Set<() => void>();

function emit(next: ThemeHoldPrefs) {
  prefs = next;
  listeners.forEach((l) => l());
}

export function normalizeThemeHold(raw: unknown): ThemeHoldPrefs {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { switchStyle: typeof r.switchStyle === "boolean" ? r.switchStyle : DEFAULT_THEME_HOLD.switchStyle };
}

export function getThemeHold(): ThemeHoldPrefs {
  return prefs;
}

export async function loadThemeHold(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await deviceStore.get(KEY);
    if (raw) emit(normalizeThemeHold(JSON.parse(raw)));
  } catch {
    // Unreadable or missing: the default stands.
  }
}

export async function setThemeHold(change: Partial<ThemeHoldPrefs>): Promise<void> {
  loaded = true;
  const next = normalizeThemeHold({ ...prefs, ...change });
  emit(next);
  try {
    await deviceStore.set(KEY, JSON.stringify(next));
  } catch {
    // Not saved: it still applies until the app closes.
  }
}

/** For tests. */
export function resetThemeHold(): void {
  loaded = false;
  prefs = DEFAULT_THEME_HOLD;
  listeners.clear();
}

export function useThemeHold(): ThemeHoldPrefs {
  useEffect(() => {
    void loadThemeHold();
  }, []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getThemeHold,
    getThemeHold,
  );
}

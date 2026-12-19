import { useSyncExternalStore } from "react";

import { deviceStore } from "@/lib/device-store";

import { deviceLocale, pickableLocale, type Locale } from "./locales";

// The app's language, readable anywhere (screens, hooks and plain functions alike). It
// starts from the phone's language, then from what was chosen on this phone, and after
// sign-in from the account's saved language. Choosing a language applies it at once.

const KEY = "ol.locale.v1";

let current: Locale = deviceLocale();
/** True once the person (or their account) chose; the phone's language no longer decides. */
let chosen = false;
const listeners = new Set<() => void>();

export const getLocale = (): Locale => current;

function emit() {
  for (const listener of listeners) listener();
}

/** Applies a language now and remembers it on this phone. */
export function setLocale(next: unknown, options: { persist?: boolean } = {}): void {
  const locale = pickableLocale(next, current);
  chosen = true;
  if (options.persist !== false) void deviceStore.set(KEY, locale).catch(() => undefined);
  if (locale === current) return;
  current = locale;
  emit();
}

/** Reads the language chosen earlier on this phone. A choice made meanwhile wins. */
export async function loadSavedLocale(): Promise<void> {
  try {
    const raw = await deviceStore.get(KEY);
    if (!raw || chosen) return;
    const locale = pickableLocale(raw, current);
    chosen = true;
    if (locale !== current) {
      current = locale;
      emit();
    }
  } catch {
    // Unreadable: the phone's language stays.
  }
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current language; the screen draws again when it changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocale);
}

/** Tests: back to a known language without touching storage. */
export function resetLocaleForTests(locale: Locale = "en"): void {
  current = locale;
  chosen = false;
  emit();
}

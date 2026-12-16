import { useCallback, useEffect, useSyncExternalStore } from "react";

import { useSession } from "@/features/auth/SessionProvider";
import { deviceStore } from "@/lib/device-store";

// The banks pinned to the top of "My Banks". Kept on this phone, per signed-in
// person. The name is stored too, so pinned banks can still be named offline.

export type Pin = { slug: string; name: string };
const MAX_PINS = 20;
const NONE: readonly Pin[] = [];
const key = (userId: string) => `ol.my-banks.pins.v1.${userId}`;

const pinsByUser = new Map<string, readonly Pin[]>();
const listeners = new Set<() => void>();

function emit(userId: string, pins: readonly Pin[]) {
  pinsByUser.set(userId, pins);
  listeners.forEach((l) => l());
}

/** Whatever was stored (old, hand-edited or corrupt) becomes a valid list. */
export function parsePins(raw: string | null): Pin[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed
      .filter((p): p is Pin => !!p && typeof p.slug === "string" && typeof p.name === "string" && !seen.has(p.slug) && !!seen.add(p.slug))
      .map(({ slug, name }) => ({ slug, name }))
      .slice(0, MAX_PINS);
  } catch {
    return [];
  }
}

/** Resolves false when the saved pins couldn't be read, so they are never overwritten by a guess. */
async function load(userId: string): Promise<boolean> {
  if (pinsByUser.has(userId)) return true;
  try {
    const raw = await deviceStore.get(key(userId));
    if (!pinsByUser.has(userId)) emit(userId, parsePins(raw));
    return true;
  } catch {
    return false;
  }
}

export async function togglePin(userId: string, pin: Pin): Promise<void> {
  if (!(await load(userId))) return;
  const current = pinsByUser.get(userId) ?? NONE;
  const next = current.some((p) => p.slug === pin.slug)
    ? current.filter((p) => p.slug !== pin.slug)
    : [...current, { slug: pin.slug, name: pin.name }].slice(-MAX_PINS);
  emit(userId, next);
  try {
    await deviceStore.set(key(userId), JSON.stringify(next));
  } catch {
    // Not saved: it still applies until the app closes.
  }
}

/** For tests. */
export function resetPins(): void {
  pinsByUser.clear();
  listeners.clear();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function usePins(): { pins: readonly Pin[]; toggle: (pin: Pin) => void } {
  const userId = useSession().session?.user.id ?? null;
  useEffect(() => {
    if (userId) void load(userId);
  }, [userId]);
  const read = () => (userId ? pinsByUser.get(userId) : undefined) ?? NONE;
  const pins = useSyncExternalStore(subscribe, read, read);
  const toggle = useCallback((pin: Pin) => {
    if (userId) void togglePin(userId, pin);
  }, [userId]);
  return { pins, toggle };
}

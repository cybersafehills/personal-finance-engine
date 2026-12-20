import { useSyncExternalStore } from "react";

import { LAUNCHER_ACTIONS, type LauncherAction } from "@/features/pay/launcher";
import { deviceStore } from "@/lib/device-store";

// Favourite Pay services on the Express home: an ordered list of launcher
// action IDs, kept on this phone per signed-in person. A favourite stores only
// an ID from LAUNCHER_ACTIONS - never a route, code, number or amount - and is
// resolved against the live list (and the live Pay config) every time it is
// drawn or tapped, so a removed or switched-off service simply disappears and a
// favourite can never reach something the normal Pay sheet would not.

export const MAX_FAVORITES = 4;
export type FavoriteId = LauncherAction["id"];

const VALID = new Set<string>(LAUNCHER_ACTIONS.map((a) => a.id));
export const favoritesKey = (userId: string) => `ol.express-favorites.v1.${userId}`;

/** Known IDs only, no duplicates, at most MAX_FAVORITES, order kept. */
export function normalizeFavorites(raw: unknown): FavoriteId[] {
  if (!Array.isArray(raw)) return [];
  const out: FavoriteId[] = [];
  for (const id of raw) {
    if (typeof id === "string" && VALID.has(id) && !out.includes(id as FavoriteId)) out.push(id as FavoriteId);
    if (out.length >= MAX_FAVORITES) break;
  }
  return out;
}

export function addFavorite(list: readonly FavoriteId[], id: FavoriteId): FavoriteId[] {
  return normalizeFavorites([...list, id]);
}
export function removeFavorite(list: readonly FavoriteId[], id: FavoriteId): FavoriteId[] {
  return list.filter((x) => x !== id);
}
/** Move one place up (-1) or down (+1); the accessible alternative to dragging. */
export function moveFavorite(list: readonly FavoriteId[], id: FavoriteId, delta: -1 | 1): FavoriteId[] {
  const i = list.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

let state: { userId: string | null; list: FavoriteId[] } = { userId: null, list: [] };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function loadFavorites(userId: string | null): Promise<void> {
  if (!userId) {
    state = { userId: null, list: [] };
    emit();
    return;
  }
  if (state.userId !== userId) {
    state = { userId, list: [] };
    emit();
  }
  try {
    const raw = await deviceStore.get(favoritesKey(userId));
    if (state.userId !== userId) return;
    state = { userId, list: normalizeFavorites(raw ? JSON.parse(raw) : []) };
    emit();
  } catch {
    // Unreadable: start with none.
  }
}

export async function saveFavorites(userId: string, list: readonly FavoriteId[]): Promise<boolean> {
  const next = normalizeFavorites(list);
  const previous = state.list;
  state = { userId, list: next };
  emit();
  try {
    await deviceStore.set(favoritesKey(userId), JSON.stringify(next));
    return true;
  } catch {
    if (state.userId === userId) {
      state = { userId, list: previous };
      emit();
    }
    return false;
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export function useFavorites(): FavoriteId[] {
  return useSyncExternalStore(subscribe, () => state.list, () => state.list);
}

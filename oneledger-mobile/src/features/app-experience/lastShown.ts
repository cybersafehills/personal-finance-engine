import { readSync, writeSync } from "@/lib/sync-kv";

// The style the app last showed, readable synchronously at launch.
//
// The real choice lives in the secure store and on the server, and Minimal also
// depends on the Pay config from the server: all of that arrives a moment after
// launch. Until it does, the app opens in the style it last showed instead of
// flashing Classic first. Only "classic" / "express" is kept: per user, plus the
// last one on this phone for the startup screen shown before the session is known.
// It never decides anything on its own: once the real values load they win.

type Shown = "classic" | "express";

const memory = new Map<string, Shown | null>();
const key = (who: string) => `ol.app-experience.shown.v1.${who}`;
const DEVICE = "device";

function read(who: string): Shown | null {
  if (memory.has(who)) return memory.get(who) ?? null;
  const raw = readSync(key(who));
  const value = raw === "express" || raw === "classic" ? raw : null;
  memory.set(who, value);
  return value;
}

export function readLastShown(userId: string | null): Shown | null {
  return userId ? read(userId) : null;
}

/** The style last shown on this phone by anyone: only for the startup screen. */
export function readLastShownOnDevice(): Shown | null {
  return read(DEVICE);
}

export function rememberShown(userId: string | null, shown: Shown): void {
  if (!userId) return;
  for (const who of [userId, DEVICE]) {
    if (memory.get(who) === shown) continue;
    memory.set(who, shown);
    writeSync(key(who), shown);
  }
}

export const resetLastShownForTests = () => memory.clear();

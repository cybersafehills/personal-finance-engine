import type { PayConfig } from "./types";
import type { PayConfigResult } from "./parse";
import { readSync, writeSync } from "@/lib/sync-kv";

const TTL = 5 * 60_000;
let cached: Partial<PayConfig> | null = null;
let savedAt = 0;
let scope = "";
let generation = 0;

// What the shell (tabs, Minimal's Home, the Pay button, Classic or Minimal) is drawn from:
// the last thing the server really said for this person and Space, kept on the phone. The
// cache above expires, and a request can fail; neither says anything about the person's
// style, so neither may change how the app looks. Only an answer can. The server still
// checks every payment itself, so an old "on" never lets one through.
type Shown = { config: Partial<PayConfig> | null };
let shown: Shown | null = null;
const shownKey = (of: string) => (/^[^:]+:[^:]+$/.test(of) ? `ol.pay-config.shown.v1.${of}` : null);

function readShown(of: string): Shown | null {
  const key = shownKey(of);
  const raw = key ? readSync(key) : null;
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Shown | null;
    if (!value || typeof value !== "object" || !("config" in value)) return null;
    return { config: value.config && typeof value.config === "object" ? value.config : null };
  } catch {
    return null;
  }
}
function keepShown(config: Partial<PayConfig> | null): void {
  const next = JSON.stringify({ config });
  if (shown && JSON.stringify(shown) === next) return;
  shown = { config };
  const key = shownKey(scope);
  if (key) writeSync(key, next);
}
/** The server's last answer for the current person and Space; null = it has never answered here. */
export function getShownPayConfig(): Shown | null {
  return shown;
}

/** For deciding what a screen offers: buttons don't come and go because the cache expired. */
export function getPayConfigForDisplay(): Partial<PayConfig> | null {
  return getPayConfigCache() ?? shown?.config ?? null;
}

export function setPayConfigCache(config: Partial<PayConfig> | null): void {
  cached = config;
  savedAt = Date.now();
}
export function getPayConfigCache(): Partial<PayConfig> | null {
  return Date.now() - savedAt < TTL ? cached : null;
}
export function setPayConfigScope(next: string): number {
  if (scope !== next) { scope = next; generation++; setPayConfigCache(null); shown = readShown(next); }
  return generation;
}
export function rememberPayConfig(result: PayConfigResult, requestedGeneration: number): PayConfigResult {
  if (requestedGeneration !== generation) return { ok: false, reason: "unauthorized", message: "" };
  if (result.ok) { const { ok: _ok, ...config } = result; setPayConfigCache(result); keepShown(config); return result; }
  // Only a real answer changes how the app looks: "Pay is off here" and "Minimal is off" both
  // come as one. No connection, a server error, a sign-in to renew or a page that wasn't found
  // (the whole service off, or being updated) is not: one bad reply used to turn Minimal into
  // Classic. "Not available" counts only where the server has never answered before.
  if (result.reason === "unavailable" && !shown) keepShown(null);
  if (result.reason !== "error") { setPayConfigCache(null); return result; }
  const prior = getPayConfigCache();
  return prior ? { ok: true, ...prior } as PayConfigResult : result;
}
export function payConfigGeneration(): number { return generation; }

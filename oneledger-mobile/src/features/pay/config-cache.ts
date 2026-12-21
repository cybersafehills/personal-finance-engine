import type { PayConfig } from "./types";
import type { PayConfigResult } from "./parse";

const TTL = 5 * 60_000;
let cached: Partial<PayConfig> | null = null;
let savedAt = 0;
let scope = "";
let generation = 0;

export function setPayConfigCache(config: Partial<PayConfig> | null): void {
  cached = config;
  savedAt = Date.now();
}
export function getPayConfigCache(): Partial<PayConfig> | null {
  return Date.now() - savedAt < TTL ? cached : null;
}
export function setPayConfigScope(next: string): number {
  if (scope !== next) { scope = next; generation++; setPayConfigCache(null); }
  return generation;
}
export function rememberPayConfig(result: PayConfigResult, requestedGeneration: number): PayConfigResult {
  if (requestedGeneration !== generation) return { ok: false, reason: "unauthorized", message: "" };
  if (result.ok) { setPayConfigCache(result); return result; }
  if (result.reason !== "error") { setPayConfigCache(null); return result; }
  const prior = getPayConfigCache();
  return prior ? { ok: true, ...prior } as PayConfigResult : result;
}
export function payConfigGeneration(): number { return generation; }

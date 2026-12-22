import { createClient } from "@supabase/supabase-js";

import { isHeldAccount, isPrelaunchHoldActive, isPrelaunchHoldConfigured } from "./prelaunch";

// Has someone flipped the launch switch in the platform console?
// (public.platform_launch_state, service role read only.)
//
// The proxy asks on signed-in requests from held accounts, so the answer is
// kept in memory for a short while. A failed read is never cached and counts
// as NOT launched: if in doubt, the hold stays on.
//
// Server code only (proxy, actions, routes): it uses the service-role key.
// It builds its own client rather than importing supabase-server.ts, whose
// "server-only" guard and load-time throw do not suit the proxy.

const DEFAULT_TTL_MS = 30_000;
let cached: { launched: boolean; at: number } | null = null;

function ttlMs(): number {
  const raw = Number(process.env.LAUNCH_STATE_CACHE_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_TTL_MS;
}

/** `fresh` skips the cache; use it before anything irreversible (sending email). */
export async function isLaunched(opts: { fresh?: boolean } = {}): Promise<boolean> {
  const now = Date.now();
  if (!opts.fresh && cached && now - cached.at < ttlMs()) return cached.launched;
  try {
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("not configured");
    const { data, error } = await createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
      .from("platform_launch_state")
      .select("launched")
      .maybeSingle();
    if (error || !data) {
      console.error("launch-state: read failed", error?.code ?? "no_row");
      return false;
    }
    cached = { launched: data.launched === true, at: now };
    return cached.launched;
  } catch {
    console.error("launch-state: read failed");
    return false;
  }
}

/** True while new accounts are held. Reads the switch only when the hold flag is on. */
export async function prelaunchHoldActive(opts: { fresh?: boolean } = {}): Promise<boolean> {
  if (!isPrelaunchHoldConfigured()) return false;
  return isPrelaunchHoldActive(await isLaunched(opts));
}

/** Whether a signed-in held account must stay on /prelaunch. Reads the switch only for held accounts. */
export async function mustStayOnLaunchingSoon(
  appMetadata: Record<string, unknown> | null | undefined,
): Promise<boolean> {
  if (!isHeldAccount(appMetadata) || !isPrelaunchHoldConfigured()) return false;
  return !(await isLaunched());
}

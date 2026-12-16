import "server-only";

import { cookies } from "next/headers";

import {
  APP_EXPERIENCE_DISCOVERY,
  discoveryEligible,
  parseAppExperience,
  parseDeviceSetting,
  parseDiscoveryState,
  resolveExperience,
  type AppExperience,
  type DeviceExperienceSetting,
  type DiscoveryRecord,
  type DiscoverySurface,
  type ResolvedExperience,
} from "../../shared/app-experience";
import { isPayServicesEnabled } from "../pay/gate";
import { getActiveWorkspaceId } from "../queries";
import { supabaseSession } from "../supabase-session-server";
import { isAppExperienceEnabled } from "./gate";

/** This browser's override ("Only on this browser"). A plain word, never a route. */
export const DEVICE_COOKIE = "ol_app_exp_device";
/** Set once per browser session by proxy.ts, so only the first visit of a session is a "launch". */
export const LAUNCH_COOKIE = "ol_launched";

export type AppExperienceState = ResolvedExperience & {
  featureEnabled: boolean;
  payAvailable: boolean;
  account: AppExperience | null;
  device: DeviceExperienceSetting;
  discovery: DiscoveryRecord | null;
};

/**
 * Everything the web needs about App Experience for the signed-in person, read
 * under RLS (their own profile row and discovery row). Failures degrade to
 * Classic with no prompts - never an error page.
 */
export async function getAppExperienceState(): Promise<AppExperienceState> {
  const workspaceId = await getActiveWorkspaceId();
  const featureEnabled = isAppExperienceEnabled(workspaceId);
  const payAvailable = isPayServicesEnabled(workspaceId);
  const jar = await cookies();
  const device = parseDeviceSetting(jar.get(DEVICE_COOKIE)?.value);
  let account: AppExperience | null = null;
  let discovery: DiscoveryRecord | null = null;
  if (featureEnabled) {
    try {
      const supabase = await supabaseSession();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const [profile, disc] = await Promise.all([
          supabase.from("profiles").select("app_experience").eq("id", user.id).maybeSingle(),
          supabase
            .from("user_feature_discovery")
            .select("state, version, shown_count, updated_at")
            .eq("user_id", user.id)
            .eq("feature_key", APP_EXPERIENCE_DISCOVERY.key)
            .maybeSingle(),
        ]);
        account = parseAppExperience((profile.data as { app_experience?: unknown } | null)?.app_experience);
        const row = disc.data as { state: unknown; version: number; shown_count: number; updated_at: string } | null;
        const state = row ? parseDiscoveryState(row.state) : null;
        discovery = row && state
          ? { state, version: row.version, shownCount: row.shown_count, updatedAt: row.updated_at }
          : null;
      }
    } catch (error) {
      console.error("getAppExperienceState failed:", error instanceof Error ? error.message : "unknown");
    }
  }
  return {
    ...resolveExperience({ account, device, featureEnabled, payAvailable }),
    featureEnabled,
    payAvailable,
    account,
    device,
    discovery,
  };
}

/** Whether an App Experience introduction may show on a surface now (shared policy). */
export function experienceDiscoveryVisible(
  state: AppExperienceState,
  surface: DiscoverySurface,
  busy = false,
): boolean {
  return discoveryEligible(surface, state.discovery, {
    featureEnabled: state.featureEnabled,
    payAvailable: state.payAvailable,
    alreadyChosen: state.account !== null || state.device !== "account",
    busy,
    now: Date.now(),
  });
}

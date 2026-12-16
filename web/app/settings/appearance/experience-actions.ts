"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

import {
  APP_EXPERIENCE_DISCOVERY,
  nextDiscoveryRecord,
  parseAppExperience,
  parseDiscoveryState,
} from "../../../shared/app-experience";
import { isAppExperienceEnabled } from "../../../lib/app-experience/gate";
import { DEVICE_COOKIE } from "../../../lib/app-experience/state";
import { getActiveWorkspaceId } from "../../../lib/queries";
import { supabaseSession } from "../../../lib/supabase-session-server";

export type ExperienceActionResult = { ok: true } | { ok: false; error: string };

// App Experience writes. Every input is validated against the two known
// values; the account value goes through the server-stamped
// set_app_experience() RPC under the caller's own RLS. Presentation only.

/** Save where OneLedger opens: for the whole account, or only on this browser. */
export async function saveAppExperience(value: unknown, scope: unknown): Promise<ExperienceActionResult> {
  const experience = parseAppExperience(value);
  if (!experience || (scope !== "account" && scope !== "device")) {
    return { ok: false, error: "That choice isn't available." };
  }
  if (!isAppExperienceEnabled(await getActiveWorkspaceId())) {
    return { ok: false, error: "App Experience isn't available right now." };
  }
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  if (scope === "device") {
    (await cookies()).set(DEVICE_COOKIE, experience, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 400,
    });
  } else {
    const { error } = await supabase.rpc("set_app_experience", { p_experience: experience });
    if (error) {
      console.error("set_app_experience failed:", error.code);
      return { ok: false, error: "Couldn't save your choice. Please try again." };
    }
  }
  await recordDiscoveryFor(user.id, "completed");
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Stop using a browser-only choice: this browser follows the account again. */
export async function clearDeviceExperience(): Promise<ExperienceActionResult> {
  (await cookies()).delete(DEVICE_COOKIE);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Record an answer to the App Experience announcement. */
export async function recordExperienceDiscovery(event: unknown): Promise<ExperienceActionResult> {
  const state = parseDiscoveryState(event);
  if (!state) return { ok: false, error: "Unknown answer." };
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };
  await recordDiscoveryFor(user.id, state);
  return { ok: true };
}

async function recordDiscoveryFor(userId: string, event: ReturnType<typeof parseDiscoveryState> & string) {
  const supabase = await supabaseSession();
  const { data } = await supabase
    .from("user_feature_discovery")
    .select("state, version, shown_count, updated_at")
    .eq("user_id", userId)
    .eq("feature_key", APP_EXPERIENCE_DISCOVERY.key)
    .maybeSingle();
  const current = data && parseDiscoveryState(data.state)
    ? { state: parseDiscoveryState(data.state)!, version: data.version, shownCount: data.shown_count, updatedAt: data.updated_at }
    : null;
  const next = nextDiscoveryRecord(current, event, new Date().toISOString());
  const { error } = await supabase.from("user_feature_discovery").upsert(
    { user_id: userId, feature_key: APP_EXPERIENCE_DISCOVERY.key, state: next.state, version: next.version, shown_count: next.shownCount },
    { onConflict: "user_id,feature_key" },
  );
  if (error) console.error("recordDiscovery failed:", error.code);
}

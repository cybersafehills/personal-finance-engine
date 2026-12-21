"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

import {
  APP_EXPERIENCE_DISCOVERY,
  nextDiscoveryRecord,
  PAY_PROMPT,
  parseAppExperience,
  parseDiscoveryState,
  payPromptEligible,
  type DiscoveryRecord,
  type DiscoveryState,
} from "../../../shared/app-experience";
import { isAppExperienceEnabled } from "../../../lib/app-experience/gate";
import { DEVICE_COOKIE, getAppExperienceState } from "../../../lib/app-experience/state";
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

type Discovery = { key: string; version: number };

async function readDiscovery(userId: string, feature: Discovery): Promise<DiscoveryRecord | null> {
  const supabase = await supabaseSession();
  const { data } = await supabase
    .from("user_feature_discovery")
    .select("state, version, shown_count, updated_at, created_at")
    .eq("user_id", userId)
    .eq("feature_key", feature.key)
    .maybeSingle();
  const state = data ? parseDiscoveryState(data.state) : null;
  return data && state
    ? { state, version: data.version, shownCount: data.shown_count, updatedAt: data.updated_at, firstShownAt: data.created_at }
    : null;
}

async function recordDiscoveryFor(
  userId: string,
  event: DiscoveryState,
  feature: Discovery = APP_EXPERIENCE_DISCOVERY,
) {
  const supabase = await supabaseSession();
  const current = await readDiscovery(userId, feature);
  const next = nextDiscoveryRecord(current, event, new Date().toISOString(), feature.version);
  const { error } = await supabase.from("user_feature_discovery").upsert(
    { user_id: userId, feature_key: feature.key, state: next.state, version: next.version, shown_count: next.shownCount },
    { onConflict: "user_id,feature_key" },
  );
  if (error) console.error("recordDiscovery failed:", error.code);
}

/**
 * Called when the Pay launcher opens: whether to offer "Want OneLedger to open
 * on Pay?" now (payPromptEligible: at most once a week, for one month from the
 * first showing, never after No thanks / Try it, never to someone who already
 * chose). When it is offered, the showing is recorded here, so the next one is
 * at least a week away.
 */
export async function offerPayPrompt(): Promise<{ show: boolean }> {
  try {
    const state = await getAppExperienceState();
    if (!state.featureEnabled || !state.payAvailable) return { show: false };
    const supabase = await supabaseSession();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { show: false };
    const record = await readDiscovery(user.id, PAY_PROMPT);
    const show = payPromptEligible(record, {
      featureEnabled: state.featureEnabled,
      payAvailable: state.payAvailable,
      alreadyChosen: state.account !== null || state.device !== "account",
      now: Date.now(),
    });
    if (show) await recordDiscoveryFor(user.id, "presented", PAY_PROMPT);
    return { show };
  } catch (error) {
    console.error("offerPayPrompt failed:", error instanceof Error ? error.message : "unknown");
    return { show: false };
  }
}

/**
 * An answer to the Pay suggestion: "deferred" (Close: next week, maybe),
 * "completed" (Try it), "dismissed" (No thanks: never again, and the other App
 * Experience reminders stop too).
 */
export async function answerPayPrompt(event: unknown): Promise<ExperienceActionResult> {
  if (event !== "deferred" && event !== "completed" && event !== "dismissed") return { ok: false, error: "Unknown answer." };
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };
  await recordDiscoveryFor(user.id, event, PAY_PROMPT);
  if (event === "dismissed") await recordDiscoveryFor(user.id, "dismissed");
  return { ok: true };
}

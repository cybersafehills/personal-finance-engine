import { deviceStore } from "@/lib/device-store";
import { getMessages } from "@/i18n";
import { supabase } from "@/api/supabase";
import { FLOW_VERSION, reconcileAnswers, sanitizeAnswers } from "./flow";
import { parseGrowthProfile, type GrowthProfile } from "../../../../web/shared/growth-profile";
import { connectGrowthTelemetry } from "./telemetry";

const LOAD_TIMEOUT_MS = 15_000;

/**
 * The saved onboarding answers. Pass the signed-in user's id when the caller has it (the
 * session already knows it): asking the auth server again can wait behind a token refresh
 * and never return, which left Goals & preferences on "Loading…" forever. Gives up after
 * 15 seconds with an error the screen can retry.
 */
export async function loadGrowthProfile(knownUserId?: string | null): Promise<GrowthProfile | null> {
  if (!supabase) return null;
  const client = supabase;
  const load = async () => {
    const userId = knownUserId ?? (await client.auth.getUser()).data.user?.id;
    if (!userId) return null;
    const { data, error } = await client.from("onboarding_personalization").select("*").eq("user_id", userId).maybeSingle();
    if (error) throw new Error(getMessages().growth.growthPrefs.loadFailed);
    const profile = parseGrowthProfile(data);
    const locallyDismissed = await deviceStore.get(`growth.paywall.${userId}`).catch(() => null);
    if (profile && locallyDismissed === "seen") {
      profile.paywallSeen = true;
      void client.rpc("complete_growth_paywall", { p_expected_user: userId }).then(() => {});
    }
    return profile;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(getMessages().growth.growthPrefs.loadFailed)), LOAD_TIMEOUT_MS); });
  try { return await Promise.race([load(), timeout]); }
  finally { clearTimeout(timer); }
}

/** A blank profile for someone who skipped onboarding, so they can still choose and save. */
export function emptyGrowthProfile(userId: string): GrowthProfile {
  return { userId, answers: reconcileAnswers(sanitizeAnswers({})), acquisition: {}, selection: null, source: "recommended", analyticsConsent: false, paywallSeen: false };
}

export async function saveGrowthProfile(profile: GrowthProfile, expectedUserId?: string): Promise<void> {
  if (!supabase) throw new Error("Not connected");
  const { data: { user } } = await supabase.auth.getUser();
  const expected = expectedUserId ?? profile.userId;
  if (!user || (expected && expected !== user.id)) throw new Error("Account changed");
  const { error } = await supabase.rpc("save_onboarding_growth", {
    p_expected_user: expected ?? user.id, p_flow_version: FLOW_VERSION, p_answers: profile.answers, p_acquisition: profile.acquisition,
    p_selection: profile.selection, p_source: profile.source, p_consent: profile.analyticsConsent,
  });
  if (error) throw error;
  await connectGrowthTelemetry(user.id, profile.analyticsConsent);
}

export async function markPaywallSeen(): Promise<void> {
  if (!supabase) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  await deviceStore.set(`growth.paywall.${user.id}`, "seen").catch(() => {});
  await supabase.rpc("complete_growth_paywall", { p_expected_user: user.id }).then(() => {}, () => {});
}

export type GrowthPresentation = { id: string; variant: "control" | "value" };
export async function loadGrowthPresentation(): Promise<GrowthPresentation | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("get_growth_presentation");
  if (error || !data || typeof data.id !== "string" || !/^[0-9a-f-]{36}$/.test(data.id) || !["control","value"].includes(data.variant)) return null;
  return data as GrowthPresentation;
}

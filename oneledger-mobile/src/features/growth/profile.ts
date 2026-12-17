import { deviceStore } from "@/lib/device-store";
import { supabase } from "@/api/supabase";
import { FLOW_VERSION } from "./flow";
import { parseGrowthProfile, type GrowthProfile } from "../../../../web/shared/growth-profile";
import { connectGrowthTelemetry } from "./telemetry";

export async function loadGrowthProfile(): Promise<GrowthProfile | null> {
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.from("onboarding_personalization").select("*").eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  const profile = parseGrowthProfile(data);
  const locallyDismissed = await deviceStore.get(`growth.paywall.${user.id}`).catch(() => null);
  if (profile && locallyDismissed === "seen") {
    profile.paywallSeen = true;
    void supabase.rpc("complete_growth_paywall", { p_expected_user: user.id }).then(() => {});
  }
  return profile;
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

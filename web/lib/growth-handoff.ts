import "server-only";
import { parseHandoff } from "../shared/growth-attribution";
import { handoffQuery } from "../shared/growth-profile";
import type { supabaseSession } from "./supabase-session-server";

/** User-editable metadata carries intent only. Revalidate it; never use it for authorization. */
export async function saveSignupHandoff(supabase: Awaited<ReturnType<typeof supabaseSession>>) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || typeof user.user_metadata.growth_handoff !== "string") return;
  const raw = new URLSearchParams(user.user_metadata.growth_handoff);
  const safe = handoffQuery(Object.fromEntries(raw));
  const handoff = parseHandoff(safe, "marketing");
  if (!handoff.selection && !safe) return;
  const { data: profile, error } = await supabase.from("profiles").select("onboarding_step").eq("id", user.id).maybeSingle();
  if (error || !profile || profile.onboarding_step === "completed") return;
  const { data: existing } = await supabase.from("onboarding_personalization").select("user_id").eq("user_id", user.id).maybeSingle();
  if (existing) return;
  const result = await supabase.rpc("save_onboarding_growth", { p_expected_user: user.id, p_flow_version: 1, p_answers: {}, p_acquisition: handoff.attribution,
    p_selection: handoff.selection, p_source: "marketing", p_consent: false });
  if (result.error) throw new Error("Could not save onboarding choices");
}

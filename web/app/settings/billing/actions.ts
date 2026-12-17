"use server";
import { revalidatePath } from "next/cache";
import { supabaseSession } from "../../../lib/supabase-session-server";

export async function dismissOnboardingPlan() {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase.rpc("complete_growth_paywall", {p_expected_user:user.id});
  if (error) throw new Error("Could not save your progress. Try again.");
  revalidatePath("/settings/billing");
}

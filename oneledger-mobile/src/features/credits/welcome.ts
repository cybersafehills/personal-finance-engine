import { supabase } from "@/api/supabase";

export type WelcomeResult = "granted" | "not_offered" | "unverified" | "error";

/** The same database call the website's button makes; safe to repeat. */
export async function claimWelcomeCredits(): Promise<WelcomeResult> {
  if (!supabase) return "error";
  try {
    const { data, error } = await supabase.rpc("claim_welcome_credits");
    if (error) return "error";
    const answer = data as { granted?: boolean; reason?: string } | null;
    if (answer?.granted) return "granted";
    return answer?.reason === "not_offered" || answer?.reason === "unverified" ? answer.reason : "error";
  } catch {
    return "error";
  }
}

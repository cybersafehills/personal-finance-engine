"use server";
import { revalidatePath } from "next/cache";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { REFERRAL_CODE } from "../../../lib/referrals/links";

export async function claimReferral(form: FormData) {
  if (process.env.REFERRALS_ENABLED !== "true") return;
  const code = form.get("code");
  if (typeof code !== "string" || !REFERRAL_CODE.test(code)) return;
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase.rpc("claim_referral", { p_code: code });
  revalidatePath("/settings/referrals");
  // Redirecting to a fixed local destination also makes form results usable
  // without JavaScript. Never expose raw RPC errors or a referrer's identity.
  const { redirect } = await import("next/navigation");
  redirect(`/settings/referrals?result=${error ? "unavailable" : "recorded"}`);
}

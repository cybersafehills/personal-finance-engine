"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { referralCodeFrom } from "../../../shared/referrals";

/** Records who invited the signed-in person. Takes a code, a spaced code or a whole invitation link. */
export async function claimReferral(form: FormData) {
  if (process.env.REFERRALS_ENABLED !== "true") return;
  const typed = form.get("code");
  const code = typeof typed === "string" ? referralCodeFrom(typed) : null;
  // Fixed local destinations: results work without JavaScript, and neither a database error nor
  // the identity of whoever invited is ever shown.
  if (!code) redirect("/settings/referrals?result=check");
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase.rpc("claim_referral", { p_code: code });
  revalidatePath("/settings/referrals");
  redirect(`/settings/referrals?result=${error ? "unavailable" : "recorded"}`);
}

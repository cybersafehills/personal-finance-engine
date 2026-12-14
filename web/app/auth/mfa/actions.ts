"use server";

import { redirect } from "next/navigation";
import { removeAuthenticators } from "../../../lib/auth/mfa-reset";
import { sendTwoStepResetCodeEmail } from "../../../lib/emails";
import { supabaseServer } from "../../../lib/supabase-server";
import { supabaseSession } from "../../../lib/supabase-session-server";

/** Emails the one-time code that completing a Support reset needs. */
export async function sendSupportResetCode(): Promise<RecoveryResult> {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again to complete the reset." };

  const { data, error } = await supabaseServer().rpc("issue_mfa_reset_code", { p_user: user.id });
  if (error) {
    console.error("sendSupportResetCode failed:", error.message);
    return { ok: false, error: "We couldn't send a code. Please try again." };
  }
  const issued = data as { status: string; code?: string; email?: string };
  if (issued.status === "wait") return { ok: false, error: "A code was just sent. Wait a minute before asking again." };
  if (issued.status === "limit") return { ok: false, error: "No more codes can be sent for this approval. Contact Support." };
  if (issued.status !== "ok" || !issued.code || !issued.email) {
    return { ok: false, error: "There is no approved reset for this account. It may have expired." };
  }
  if (!await sendTwoStepResetCodeEmail(issued.email, issued.code)) {
    return { ok: false, error: "The email could not be sent. Please try again in a minute." };
  }
  return { ok: true };
}

export async function completeSupportReset(code: string): Promise<RecoveryResult> {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again to complete the reset." };

  const admin = supabaseServer();
  const { data, error } = await admin.rpc("claim_mfa_reset", {
    p_user: user.id,
    p_code: String(code).slice(0, 32),
  });
  const claim = data as { status: string; id?: string } | null;
  if (error || claim?.status !== "ok") {
    if (error) console.error("completeSupportReset failed:", error.message);
    const reason = claim?.status === "invalid"
      ? "That code is not right."
      : claim?.status === "code_expired"
      ? "That code has expired. Ask for a new one."
      : claim?.status === "cancelled"
      ? "Too many wrong codes, so the approval was withdrawn. Contact Support."
      : "There is no approved reset for this account. It may have expired.";
    return { ok: false, error: reason };
  }
  if (await removeAuthenticators(user.id, user.email)) {
    await endAllSessions(supabase);
    redirect(SIGNED_OUT_WITHOUT_TWO_STEP);
  }
  await admin.rpc("release_mfa_reset", { p_id: claim.id });
  return { ok: false, error: "The reset did not finish. Please try again." };
}

// Redirect from the action, not the form: signing out re-renders /auth/mfa,
// whose own redirect could reach the browser first and drop the notice.
const SIGNED_OUT_WITHOUT_TWO_STEP = "/login?next=/auth/mfa/setup&two_step=off";

// Removing a factor leaves existing sessions alive, including one that was
// waiting at the code prompt, so recovery ends all of them.
async function endAllSessions(supabase: Awaited<ReturnType<typeof supabaseSession>>) {
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (!error) return;
  console.error("endAllSessions failed:", error.message);
  await supabase.auth.signOut({ scope: "local" });
}

/** Called once the new authenticator is verified, so this session is aal2. */
export async function finishReenrollment(): Promise<RecoveryResult> {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again to finish." };
  // The database checks the two-step code and the session itself.
  const { error } = await supabase.rpc("complete_mfa_reenrollment");
  if (error) {
    console.error("finishReenrollment failed:", error.message);
    return { ok: false, error: "We couldn't finish. Sign out, sign in again and retry." };
  }
  const flag = await supabaseServer().auth.admin.updateUserById(user.id, {
    app_metadata: { mfa_reenroll: false },
  });
  if (flag.error) console.error("finishReenrollment flag failed:", flag.error.message);
  return { ok: true };
}

export type RecoveryResult = { ok: true } | { ok: false; error: string };

// Reachable with a password-only session by design, so it checks the caller
// itself: the account is always the signed-in one, never a form value.
export async function redeemRecoveryCode(code: string): Promise<RecoveryResult> {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again, then enter your code." };

  const { data, error } = await supabaseServer().rpc("redeem_mfa_recovery_code", {
    p_user: user.id,
    p_code: String(code).slice(0, 64),
  });
  if (error) {
    console.error("redeemRecoveryCode failed:", error.message);
    return { ok: false, error: "We couldn't check that code. Please try again." };
  }
  if (data === "locked") {
    return { ok: false, error: "Too many wrong codes. Try again in an hour." };
  }
  if (data !== "ok") return { ok: false, error: "That recovery code was not accepted." };

  if (!await removeAuthenticators(user.id, user.email)) {
    return { ok: false, error: "Your code was accepted but recovery did not finish. Use another code." };
  }
  await endAllSessions(supabase);
  redirect(SIGNED_OUT_WITHOUT_TWO_STEP);
}

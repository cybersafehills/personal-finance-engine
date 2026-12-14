"use server";

import { removeAuthenticators } from "../../../lib/auth/mfa-reset";
import { supabaseServer } from "../../../lib/supabase-server";
import { supabaseSession } from "../../../lib/supabase-session-server";

export async function completeSupportReset(): Promise<RecoveryResult> {
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again to complete the reset." };

  const admin = supabaseServer();
  const { data: grant, error } = await admin.rpc("claim_mfa_reset", { p_user: user.id });
  if (error || !grant) {
    if (error) console.error("completeSupportReset failed:", error.message);
    return { ok: false, error: "There is no approved reset for this account. It may have expired." };
  }
  if (await removeAuthenticators(user.id, user.email)) {
    await endAllSessions(supabase);
    return { ok: true };
  }
  await admin.rpc("release_mfa_reset", { p_id: grant });
  return { ok: false, error: "The reset did not finish. Please try again." };
}

// Removing a factor leaves existing sessions alive, including one that was
// waiting at the code prompt, so recovery ends all of them.
async function endAllSessions(supabase: Awaited<ReturnType<typeof supabaseSession>>) {
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (!error) return;
  console.error("endAllSessions failed:", error.message);
  await supabase.auth.signOut({ scope: "local" });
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
  return { ok: true };
}

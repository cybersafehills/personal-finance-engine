import "server-only";

import { sendTwoStepRemovedEmail } from "../emails";
import { supabaseServer } from "../supabase-server";

/**
 * Removes every authenticator on an account, voids its recovery codes and tells
 * the owner. A recovery step cannot create a two-step session, so this is what
 * lets the password work again. The caller must already have verified both the
 * session and the recovery proof for this exact user.
 */
export async function removeAuthenticators(
  userId: string,
  email: string | undefined,
): Promise<boolean> {
  const admin = supabaseServer();
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error) {
    console.error("removeAuthenticators list failed:", error.message);
    return false;
  }
  for (const factor of data.factors) {
    const removed = await admin.auth.admin.mfa.deleteFactor({ userId, id: factor.id });
    if (removed.error) {
      console.error("removeAuthenticators delete failed:", removed.error.message);
      return false;
    }
  }
  const cleared = await admin.rpc("clear_mfa_recovery_codes", { p_user: userId });
  if (cleared.error) console.error("removeAuthenticators clear failed:", cleared.error.message);
  if (email) await sendTwoStepRemovedEmail(email);
  return true;
}

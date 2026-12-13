"use server";

import { supabaseSession } from "../../../lib/supabase-session-server";
import { siteUrl } from "../../../lib/site-url";
import { allowRequest, requestIp, TOO_MANY } from "../../../lib/rate-limit-db";
import { passwordError } from "../../../lib/registration";

export type ResetResult = { ok: true } | { ok: false; error: string };

export async function requestPasswordReset(email: string): Promise<ResetResult> {
  if (
    !(await allowRequest("reset-ip", await requestIp(), 10, 600)) ||
    !(await allowRequest("reset-email", email.trim().toLowerCase(), 3, 3600))
  ) {
    return { ok: false, error: TOO_MANY };
  }
  const supabase = await supabaseSession();

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl()}/auth/callback?next=/auth/reset-password/confirm`,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export async function updatePassword(password: string): Promise<ResetResult> {
  const policyError = passwordError(password);
  if (policyError) {
    return { ok: false, error: policyError };
  }

  const supabase = await supabaseSession();

  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

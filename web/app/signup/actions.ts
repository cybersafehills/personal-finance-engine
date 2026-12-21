"use server";

import { handoffQuery } from "../../shared/growth-profile";
import { saveSignupHandoff } from "../../lib/growth-handoff";
import { cookies, headers } from "next/headers";
import { allowRequest, requestIp, TOO_MANY } from "../../lib/rate-limit-db";
import { supabaseSession } from "../../lib/supabase-session-server";
import { siteUrl } from "../../lib/site-url";
import { internalRedirectPath } from "../../lib/internal-redirect";
import {
  encodePendingValue,
  PENDING_VERIFICATION_EMAIL_COOKIE,
  PENDING_VERIFICATION_NEXT_COOKIE,
  pendingVerificationCookieOptions,
  VERIFICATION_RESEND_AT_COOKIE,
  VERIFICATION_RESEND_COOLDOWN_SECONDS,
} from "../../lib/pending-verification";
import { sendPrelaunchWelcomeEmail } from "../../lib/emails";
import {
  countdownPhrase,
  countdownTo,
  isPrelaunchHoldActive,
  launchAt,
  launchDateLabel,
  PRELAUNCH_HOLD_KEY,
} from "../../lib/prelaunch";
import { supabaseServer } from "../../lib/supabase-server";
import {
  registrationErrorMessage,
  validateRegistration,
} from "../../lib/registration";

export type SignUpResult =
  | { ok: true; needsConfirmation: boolean }
  /** Pre-launch hold: account saved, sign-in not open yet. */
  | { ok: true; prelaunch: true }
  | { ok: false; error: string };

export async function signUp(
  email: string,
  password: string,
  next: string,
  handoff = "",
): Promise<SignUpResult> {
  const validation = validateRegistration(email, password);
  if (validation.error) {
    return { ok: false, error: validation.error };
  }

  // Per IP (generous: offices and mobile carriers share one) and per email
  // (stops mail-bombing one inbox).
  if (
    !(await allowRequest("signup-ip", await requestIp(), 100, 600)) ||
    !(await allowRequest("signup-email", validation.email, 5, 3600))
  ) {
    return { ok: false, error: TOO_MANY };
  }

  if (isPrelaunchHoldActive()) {
    return holdSignUp(validation.email, password);
  }

  const nextPath = internalRedirectPath(next);
  const supabase = await supabaseSession();

  // A fixed path, not a "verify and redirect" hop carrying `next` in its
  // query - /auth/confirm/actions.ts reads the actual destination back out
  // of PENDING_VERIFICATION_NEXT_COOKIE (set just below) once the token is
  // spent. That page also doesn't verify anything on its own GET load -
  // see its actions.ts comment for why (email security scanners prefetch
  // links, burning the one-time token before a real click ever happens).
  const emailRedirectTo = new URL("/auth/confirm", siteUrl());

  const { data, error } = await supabase.auth.signUp({
    email: validation.email,
    password,
    options: {
      emailRedirectTo: emailRedirectTo.toString(),
      data: { growth_handoff: handoffQuery(Object.fromEntries(new URLSearchParams(handoff.slice(0, 2048)))) },
    },
  });

  if (error) {
    return { ok: false, error: registrationErrorMessage(error.message) };
  }

  if (!data.session) {
    const cookieStore = await cookies();
    const options = pendingVerificationCookieOptions(
      (await headers()).get("host"),
    );
    cookieStore.set(
      PENDING_VERIFICATION_EMAIL_COOKIE,
      encodePendingValue(validation.email),
      options,
    );
    cookieStore.set(
      PENDING_VERIFICATION_NEXT_COOKIE,
      encodePendingValue(nextPath),
      options,
    );
    cookieStore.set(
      VERIFICATION_RESEND_AT_COOKIE,
      String(Date.now() + VERIFICATION_RESEND_COOLDOWN_SECONDS * 1000),
      options,
    );
  }

  // handle_new_user() (20260821000000_phase_b_identity_and_tenancy.sql)
  // provisions the profile/workspace/membership immediately on the
  // auth.users insert, regardless of confirmation state - "normal
  // financial use" is what email verification gates, not the
  // workspace's existence. If Supabase Auth already has a confirmed
  // session (email confirmations disabled in this environment),
  // data.session is set and the user is already signed in.
  if (data.session) await saveSignupHandoff(supabase).catch(() => {});
  return { ok: true, needsConfirmation: !data.session };
}

/**
 * Pre-launch hold (lib/prelaunch.ts). Creates the same account signUp would
 * (handle_new_user still provisions the profile and workspace, so it shows in
 * the platform console), but:
 *  - the address stays UNCONFIRMED, so the account cannot sign in and nobody
 *    can claim someone else's address by typing it in;
 *  - app_metadata carries the hold flag (writable only with the service role);
 *  - Supabase's confirmation email is NOT sent (admin createUser never sends
 *    one); our own countdown email goes out instead.
 */
async function holdSignUp(email: string, password: string): Promise<SignUpResult> {
  const admin = supabaseServer();
  const { error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: false,
    app_metadata: { [PRELAUNCH_HOLD_KEY]: true },
  });

  if (error) {
    // Mirror signUp(): an already-registered address gets the same neutral
    // result as a new one, so the form never reveals who has an account.
    const duplicate = /already|registered|exists/i.test(error.message);
    if (!duplicate) {
      return { ok: false, error: registrationErrorMessage(error.message) };
    }
  } else {
    const launch = launchAt();
    await sendPrelaunchWelcomeEmail(email, {
      phrase: countdownPhrase(countdownTo(launch)),
      dateLabel: launchDateLabel(launch),
    });
  }
  return { ok: true, prelaunch: true };
}

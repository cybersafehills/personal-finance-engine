"use server";

import { allowRequest, requestIp } from "../../lib/rate-limit-db";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  decodePendingValue,
  encodePendingValue,
  PENDING_VERIFICATION_EMAIL_COOKIE,
  PENDING_VERIFICATION_NEXT_COOKIE,
  pendingVerificationCookieOptions,
  signupConfirmationNext,
  VERIFICATION_RESEND_AT_COOKIE,
  VERIFICATION_RESEND_COOLDOWN_SECONDS,
} from "../../lib/pending-verification";
import { internalRedirectPath } from "../../lib/internal-redirect";
import {
  registrationErrorMessage,
  SIGNUP_CODE_LENGTH,
} from "../../lib/registration";
import { siteUrl } from "../../lib/site-url";
import { supabaseSession } from "../../lib/supabase-session-server";

export type ResendVerificationResult =
  | { ok: true; resendAvailableAt: number }
  | { ok: false; error: string; resendAvailableAt?: number };

export type VerifyCodeResult = { ok: false; error: string };

// Inline alternative to the emailed link: the same "Confirm signup" email
// also carries a code ({{ .Token }} in the Supabase template).
// Verifying it here lands the user in exactly the same place the link
// would (PENDING_VERIFICATION_NEXT_COOKIE, else /onboarding/profile).
// Returns only on failure - success redirects.
export async function verifySignupCode(
  rawCode: string,
): Promise<VerifyCodeResult> {
  const code = rawCode.replace(/\D/g, "").trim();
  if (code.length !== SIGNUP_CODE_LENGTH) {
    return {
      ok: false,
      error: `Enter the ${SIGNUP_CODE_LENGTH}-digit code from the email.`,
    };
  }

  const cookieStore = await cookies();
  const email = decodePendingValue(
    cookieStore.get(PENDING_VERIFICATION_EMAIL_COOKIE)?.value,
  );
  if (!email) {
    return {
      ok: false,
      error:
        "We lost track of which address you're verifying. Start again from sign up.",
    };
  }

  const supabase = await supabaseSession();
  const { error } = await supabase.auth.verifyOtp({
    type: "email",
    email,
    token: code,
  });

  if (error) {
    return {
      ok: false,
      error: /expired|invalid/i.test(error.message)
        ? // The server gives one answer for a wrong code and an old one.
          "That code is wrong or has expired. Check it, or send a fresh one below."
        : "We couldn't check that code. Try again.",
    };
  }

  const storedNext = decodePendingValue(
    cookieStore.get(PENDING_VERIFICATION_NEXT_COOKIE)?.value,
  );
  const next = internalRedirectPath(
    signupConfirmationNext(storedNext ?? "/"),
    "/onboarding/profile",
  );

  cookieStore.delete(PENDING_VERIFICATION_EMAIL_COOKIE);
  cookieStore.delete(PENDING_VERIFICATION_NEXT_COOKIE);
  cookieStore.delete(VERIFICATION_RESEND_AT_COOKIE);

  redirect(next);
}

export async function resendVerificationEmail(
  typedEmail?: string,
): Promise<ResendVerificationResult> {
  const cookieStore = await cookies();
  // The address remembered from sign-up; when it is gone (cookie expired, other
  // browser) the person can type it instead of being sent back to the start.
  const typed = typedEmail?.trim().toLowerCase() ?? "";
  const email = decodePendingValue(
    cookieStore.get(PENDING_VERIFICATION_EMAIL_COOKIE)?.value,
  ) ?? (/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(typed) && typed.length <= 254 ? typed : null);
  const resendAvailableAt = Number(
    cookieStore.get(VERIFICATION_RESEND_AT_COOKIE)?.value ?? 0,
  );

  if (!email) {
    return {
      ok: false,
      error:
        "Start again with your email address so we know where to send the link.",
    };
  }

  if (Number.isFinite(resendAvailableAt) && resendAvailableAt > Date.now()) {
    return {
      ok: false,
      error: "Please wait before requesting another email.",
      resendAvailableAt,
    };
  }

  // The cooldown cookie above is bypassable (a bot just drops it), so the
  // real cap is server-side.
  if (
    !(await allowRequest("resend-email", email, 5, 3600)) ||
    !(await allowRequest("resend-ip", await requestIp(), 100, 3600))
  ) {
    return { ok: false, error: "Too many emails requested. Try again later." };
  }

  // Fixed path - PENDING_VERIFICATION_NEXT_COOKIE (untouched here, still
  // set from the original signup) is what actually determines where
  // /auth/confirm sends the visitor once the token is spent.
  const emailRedirectTo = new URL("/auth/confirm", siteUrl());

  const supabase = await supabaseSession();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: emailRedirectTo.toString() },
  });

  if (error) {
    return { ok: false, error: registrationErrorMessage(error.message) };
  }

  const nextResendAt = Date.now() + VERIFICATION_RESEND_COOLDOWN_SECONDS * 1000;
  if (!decodePendingValue(cookieStore.get(PENDING_VERIFICATION_EMAIL_COOKIE)?.value)) {
    cookieStore.set(
      PENDING_VERIFICATION_EMAIL_COOKIE,
      encodePendingValue(email),
      pendingVerificationCookieOptions((await headers()).get("host")),
    );
  }
  cookieStore.set(
    VERIFICATION_RESEND_AT_COOKIE,
    String(nextResendAt),
    pendingVerificationCookieOptions((await headers()).get("host")),
  );
  return { ok: true, resendAvailableAt: nextResendAt };
}

"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  SIGNIN_GREETING_COOKIE,
  SIGNIN_GREETING_MAX_AGE_S,
  shouldMarkGreeting,
} from "../../lib/brand/signin-greeting";
import { allowRequest, requestIp, TOO_MANY } from "../../lib/rate-limit-db";
import { supabaseSession } from "../../lib/supabase-session-server";
import { passwordSignIn } from "../../lib/auth/password-sign-in";
import { internalRedirectPath } from "../../lib/internal-redirect";
import {
  encodePendingValue,
  PENDING_VERIFICATION_EMAIL_COOKIE,
  PENDING_VERIFICATION_NEXT_COOKIE,
  pendingVerificationCookieOptions,
  VERIFICATION_RESEND_AT_COOKIE,
  VERIFICATION_RESEND_COOLDOWN_SECONDS,
} from "../../lib/pending-verification";
import { siteUrl } from "../../lib/site-url";
import { prelaunchHoldActive } from "../../lib/launch-state";
import { isHeldAccount, PRELAUNCH_PATH } from "../../lib/prelaunch";

export type AuthActionResult = { ok: true } | { ok: false; error: string };

export async function signIn(
  email: string,
  password: string,
  next: string,
): Promise<AuthActionResult> {
  // High on purpose: mobile carriers put many people behind one address. Guessing
  // one account's password is stopped by the per-account lockout below.
  if (!(await allowRequest("login-ip", await requestIp(), 200, 300))) {
    return { ok: false, error: TOO_MANY };
  }
  const supabase = await supabaseSession();
  // Lockout, attempt log and security emails live in the shared helper so
  // the mobile API (app/api/mobile/auth/sign-in) behaves identically.
  const result = await passwordSignIn(supabase, email, password);
  const held = await prelaunchHoldActive();
  if (!result.ok) {
    // Pre-launch hold: a held account's address is unconfirmed, and Supabase
    // only says so once the password was right. Show "Launching soon" instead of
    // an "email not confirmed" error. Wrong passwords still get the normal error.
    if (held && /not confirmed/i.test(result.error)) {
      redirect(PRELAUNCH_PATH);
    }
    // After launch: a held account that never got (or lost) its opening email
    // signs in with the right password and is told to confirm. Send a fresh
    // confirmation and land on the verify page, whose code/link/resend UI is
    // the supported way in. Only reachable with the correct password.
    if (!held && /not confirmed/i.test(result.error)) {
      await startVerification(supabase, email, safeNextFor(next));
    }
    return { ok: false, error: result.error };
  }

  // Backstop: a held account that somehow has a session never reaches the app.
  if (held) {
    const { data } = await supabase.auth.getUser();
    if (isHeldAccount(data.user?.app_metadata)) {
      await supabase.auth.signOut();
      redirect(PRELAUNCH_PATH);
    }
  }

  const safeNext = internalRedirectPath(next);
  // Presentation only (see lib/brand/signin-greeting.ts). Cleared first so a
  // previous account's marker can never greet this one.
  const cookieStore = await cookies();
  cookieStore.delete(SIGNIN_GREETING_COOKIE);
  if (shouldMarkGreeting(safeNext)) {
    cookieStore.set(SIGNIN_GREETING_COOKIE, String(Date.now()), {
      maxAge: SIGNIN_GREETING_MAX_AGE_S,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  if (result.mfaRequired) {
    redirect(`/auth/mfa?next=${encodeURIComponent(safeNext)}`);
  }

  redirect(safeNext);
}

function safeNextFor(next: string): string {
  return internalRedirectPath(next);
}

async function startVerification(
  supabase: Awaited<ReturnType<typeof supabaseSession>>,
  rawEmail: string,
  nextPath: string,
): Promise<never> {
  const email = rawEmail.trim().toLowerCase();
  const cookieStore = await cookies();
  const options = pendingVerificationCookieOptions((await headers()).get("host"));
  // Best-effort: the verify page has its own resend if this is rate limited.
  await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: new URL("/auth/confirm", siteUrl()).toString() },
  });
  cookieStore.set(PENDING_VERIFICATION_EMAIL_COOKIE, encodePendingValue(email), options);
  cookieStore.set(PENDING_VERIFICATION_NEXT_COOKIE, encodePendingValue(nextPath), options);
  cookieStore.set(
    VERIFICATION_RESEND_AT_COOKIE,
    String(Date.now() + VERIFICATION_RESEND_COOLDOWN_SECONDS * 1000),
    options,
  );
  redirect("/verify-email");
}

export async function signOut(): Promise<void> {
  const supabase = await supabaseSession();
  await supabase.auth.signOut();
  (await cookies()).delete(SIGNIN_GREETING_COOKIE);
  redirect("/login");
}

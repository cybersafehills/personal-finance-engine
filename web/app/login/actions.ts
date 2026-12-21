"use server";

import { cookies } from "next/headers";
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
import { isHeldAccount, isPrelaunchHoldActive, PRELAUNCH_PATH } from "../../lib/prelaunch";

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
  if (!result.ok) {
    // Pre-launch hold: a held account's address is unconfirmed, and Supabase
    // only says so once the password was right. Show the countdown instead of
    // an "email not confirmed" error. Wrong passwords still get the normal error.
    if (isPrelaunchHoldActive() && /not confirmed/i.test(result.error)) {
      redirect(PRELAUNCH_PATH);
    }
    return { ok: false, error: result.error };
  }

  // Backstop: a held account that somehow has a session never reaches the app.
  if (isPrelaunchHoldActive()) {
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

export async function signOut(): Promise<void> {
  const supabase = await supabaseSession();
  await supabase.auth.signOut();
  (await cookies()).delete(SIGNIN_GREETING_COOKIE);
  redirect("/login");
}

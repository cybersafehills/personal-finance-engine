// What a signed-in person can reach before entering their two-step code.
// Zero server imports: the proxy, the layout and unit tests all use it.
import { mfaSatisfied, tokenAal } from "../mobile-api.ts";

/** True when a verified factor exists and this session has not used it. */
export function owesSecondFactor(
  accessToken: string | null | undefined,
  factors: ReadonlyArray<{ status?: string }> | null | undefined,
): boolean {
  return !mfaSatisfied(accessToken ? tokenAal(accessToken) : null, factors);
}

/**
 * True after a recovery until a new authenticator is set up and used in this
 * session. The flag is in app_metadata, which only the server can write; the
 * database enforces the same rule itself.
 */
export function owesReenrollment(
  accessToken: string | null | undefined,
  appMetadata: Record<string, unknown> | null | undefined,
): boolean {
  return appMetadata?.mfa_reenroll === true && (!accessToken || tokenAal(accessToken) !== "aal2");
}

// Sign-in, sign-out and recovery pages, plus pages anyone can open anyway.
// "/invite" is deliberately absent: accepting one changes who sees what.
const OPEN_PATHS = [
  "/auth",
  "/login",
  "/signup",
  "/verify-email",
  "/prelaunch",
  "/legal",
  "/pair",
  "/verify",
  "/api/verify",
  "/r",
  "/join",
  "/advertiser",
  "/api/growth/configuration",
];

export function openBeforeSecondFactor(pathname: string): boolean {
  return OPEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * True while an account is paused, suspended or waiting to be deleted (Platform
 * Console). Supabase Auth refuses sign-in and refresh, and the database refuses
 * data; this stops pages for a session that is still open.
 */
export function accountBlocked(user: { banned_until?: string | null } | null | undefined, now: number = Date.now()): boolean {
  return !!user?.banned_until && Date.parse(user.banned_until) > now;
}

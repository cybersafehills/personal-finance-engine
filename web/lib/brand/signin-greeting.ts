// The returning-user welcome is presentation state, not auth state. Only the
// password sign-in action (an explicit sign-in) sets this short-lived cookie,
// and only when the destination is Home. Session restore, token refresh,
// reloads and auth callbacks never set it, so they can never greet. Nothing
// reads it to decide access or routing.

export const SIGNIN_GREETING_COOKIE = "ol_signin_greeting";
/** Long enough to enter a second factor, short enough to expire if abandoned. */
export const SIGNIN_GREETING_MAX_AGE_S = 600;

/** A protected deep link has somewhere to be: no greeting. */
export function shouldMarkGreeting(destination: string): boolean {
  return destination === "/";
}

/**
 * True once the first signed-in screen is something other than Home (an
 * onboarding step, say). The sign-in and second-factor screens are still on
 * the way, so they keep the marker.
 */
export function shouldDiscardGreeting(pathname: string): boolean {
  return pathname !== "/" && pathname !== "/login" && !pathname.startsWith("/auth/");
}

/** `document.cookie` assignment that removes the marker. */
export const EXPIRE_SIGNIN_GREETING = `${SIGNIN_GREETING_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;

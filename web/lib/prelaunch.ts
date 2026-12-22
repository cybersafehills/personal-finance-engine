// Pre-launch hold. While the mobile apps are still being built, the web app
// takes sign-ups (the account is created and shows in the platform console)
// but does not let a new account use the product. Instead the person sees
// "Launching soon", here and in the email they are sent. There is no date:
// the hold ends only when someone flips the launch switch in the platform
// console (public.platform_launch_state, read by lib/launch-state.ts).
//
// Pure and dependency-free on purpose: the proxy, server actions, pages and
// Deno tests all import it. Whether the platform has launched is passed in.

/** Stamped into a held account's app_metadata (service role only, never user-editable). */
export const PRELAUNCH_HOLD_KEY = "prelaunch_hold";
export const PRELAUNCH_PATH = "/prelaunch";

type Env = Record<string, string | undefined>;

/** Whether the hold is switched on at all. Only then does the launch switch matter. */
export function isPrelaunchHoldConfigured(env: Env = process.env): boolean {
  return env.PRELAUNCH_HOLD_ENABLED === "true";
}

/** True while new accounts are held: the flag is exactly "true" and nobody has launched. */
export function isPrelaunchHoldActive(launched: boolean, env: Env = process.env): boolean {
  return isPrelaunchHoldConfigured(env) && !launched;
}

export function isHeldAccount(
  appMetadata: Record<string, unknown> | null | undefined,
): boolean {
  return appMetadata?.[PRELAUNCH_HOLD_KEY] === true;
}

/**
 * Whether a signed-in request must be kept on the "Launching soon" page. Held
 * accounts cannot normally hold a session at all (their email is
 * unconfirmed); this is the backstop for one that does, for instance if an
 * operator confirms the address from the console while the hold is still on.
 */
export function mustStayOnCountdown(
  appMetadata: Record<string, unknown> | null | undefined,
  launched: boolean,
  env: Env = process.env,
): boolean {
  return isHeldAccount(appMetadata) && isPrelaunchHoldActive(launched, env);
}

/**
 * Whether the app's sign-in answers "not open yet". Two kinds of account are
 * unconfirmed during the hold: one made on the website (held), and one made in
 * the app that still owes its emailed code (not held; it must reach the code
 * screen). `lookUpHeld` tells them apart. It is asked only after Supabase said
 * "not confirmed", which it says only when the password was right, so this
 * reveals nothing to someone guessing. If the lookup fails, the account is
 * treated as held, as before.
 *
 * An account with a confirmed email and no hold flag always signs in, hold or no
 * hold: that is what lets App Review in (docs/prelaunch-opening-runbook.md).
 */
export async function isSignInHeld(
  result:
    | { ok: true; appMetadata: Record<string, unknown> | null | undefined }
    | { ok: false; error: string },
  lookUpHeld: () => Promise<boolean>,
  holdActive: () => Promise<boolean>,
): Promise<boolean> {
  // The launch switch is read only for someone who could be held at all.
  const couldBeHeld = result.ok ? isHeldAccount(result.appMetadata) : /not confirmed/i.test(result.error);
  if (!couldBeHeld) return false;
  if (!(await holdActive())) return false;
  if (result.ok) return true;
  try {
    return await lookUpHeld();
  } catch {
    return true;
  }
}

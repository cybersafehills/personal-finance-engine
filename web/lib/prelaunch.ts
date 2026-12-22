// Pre-launch hold. While the mobile apps are still being built, the web app
// takes sign-ups (the account is created and shows in the platform console)
// but does not let a new account use the product. Instead the person sees a
// countdown to launch, here and in the email they are sent.
//
// Pure and dependency-free on purpose: the proxy (edge-style runtime), server
// actions, pages and Deno tests all import it.
//
// The hold turns itself off at LAUNCH_AT, so "open the doors again" needs no
// deploy. To open early, unset PRELAUNCH_HOLD_ENABLED.

/** Same instant as marketing/src/config.ts LAUNCH_AT (Kigali time). */
export const DEFAULT_LAUNCH_AT = "2027-01-01T00:00:00+02:00";
/** Stamped into a held account's app_metadata (service role only, never user-editable). */
export const PRELAUNCH_HOLD_KEY = "prelaunch_hold";
export const PRELAUNCH_PATH = "/prelaunch";

type Env = Record<string, string | undefined>;

export function launchAt(env: Env = process.env): Date {
  const configured = new Date(env.PRELAUNCH_LAUNCH_AT ?? "");
  return Number.isNaN(configured.getTime())
    ? new Date(DEFAULT_LAUNCH_AT)
    : configured;
}

/** True while new accounts are held: the flag is exactly "true" and launch has not happened. */
export function isPrelaunchHoldActive(
  env: Env = process.env,
  now: Date = new Date(),
): boolean {
  return env.PRELAUNCH_HOLD_ENABLED === "true" &&
    now.getTime() < launchAt(env).getTime();
}

export function isHeldAccount(
  appMetadata: Record<string, unknown> | null | undefined,
): boolean {
  return appMetadata?.[PRELAUNCH_HOLD_KEY] === true;
}

export type Countdown = {
  days: number;
  hours: number;
  minutes: number;
  launched: boolean;
};

export function countdownTo(launch: Date, now: Date = new Date()): Countdown {
  const ms = launch.getTime() - now.getTime();
  if (ms <= 0) return { days: 0, hours: 0, minutes: 0, launched: true };
  const minutesTotal = Math.floor(ms / 60_000);
  return {
    days: Math.floor(minutesTotal / 1440),
    hours: Math.floor((minutesTotal % 1440) / 60),
    minutes: minutesTotal % 60,
    launched: false,
  };
}

/** "12 days to go", "1 day to go", "Less than a day to go". */
export function countdownPhrase(c: Countdown): string {
  if (c.launched) return "We have launched";
  if (c.days >= 1) return `${c.days} ${c.days === 1 ? "day" : "days"} to go`;
  return "Less than a day to go";
}

/** "1 January 2027", in Kigali time so every reader sees the same day. */
export function launchDateLabel(launch: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Kigali",
  }).format(launch);
}

/**
 * Whether a signed-in request must be kept on the countdown page. Held
 * accounts cannot normally hold a session at all (their email is unconfirmed);
 * this is the backstop for one that does, for instance if an operator confirms
 * the address from the console while the hold is still on.
 */
export function mustStayOnCountdown(
  appMetadata: Record<string, unknown> | null | undefined,
  env: Env = process.env,
  now: Date = new Date(),
): boolean {
  return isHeldAccount(appMetadata) && isPrelaunchHoldActive(env, now);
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
  env: Env = process.env,
  now: Date = new Date(),
): Promise<boolean> {
  if (!isPrelaunchHoldActive(env, now)) return false;
  if (result.ok) return isHeldAccount(result.appMetadata);
  if (!/not confirmed/i.test(result.error)) return false;
  try {
    return await lookUpHeld();
  } catch {
    return true;
  }
}

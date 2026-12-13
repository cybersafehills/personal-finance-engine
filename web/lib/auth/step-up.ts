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
  "/api/growth/configuration",
];

export function openBeforeSecondFactor(pathname: string): boolean {
  return OPEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

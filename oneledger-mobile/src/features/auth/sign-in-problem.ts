// What the sign-in screen says when signing in fails. The wording follows the
// approved first-run boards (wrong details, too many attempts, can't connect).
// Anything not recognised keeps the server's own sentence.

export const SIGN_IN_UNREACHABLE = "Couldn't sign in. Check your connection and try again.";

export type SignInProblem =
  /** Shown under the password box. */
  | { kind: "inline"; message: string }
  /** The account or this phone has been paused for a while. No countdown: the server sends no time. */
  | { kind: "paused"; title: string; message: string }
  /** No usable answer. Also covers a server fault, so it never claims the phone is offline. */
  | { kind: "unreachable"; title: string; message: string };

export function signInProblem(result: { message: string; code?: string }): SignInProblem {
  if (result.code === "rate_limited") {
    return { kind: "paused", title: "Too many attempts", message: "Try again in a minute." };
  }
  if (result.code === "locked_out") {
    return { kind: "paused", title: "Too many attempts", message: "Try again in a few minutes." };
  }
  // The server's invalid_credentials code also covers other refusals (an
  // unconfirmed email, for one), so the message decides.
  if (result.code === "invalid_credentials" && /invalid (login credentials|email or password)/i.test(result.message)) {
    return { kind: "inline", message: "Email or password is incorrect." };
  }
  if (result.message === SIGN_IN_UNREACHABLE) {
    return { kind: "unreachable", title: "Couldn't sign in", message: "Check your connection and try again." };
  }
  return { kind: "inline", message: result.message };
}

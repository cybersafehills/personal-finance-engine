// What the sign-in screen says when signing in fails. The wording follows the
// approved first-run boards (wrong details, too many attempts, can't connect).
// Anything not recognised keeps the server's own sentence.
import { getMessages } from "@/i18n";

export const SIGN_IN_UNREACHABLE = "Couldn't sign in. Check your connection and try again.";

const SERVER_UNREACHABLE = /^(TypeError: )?(fetch failed|failed to fetch|network request failed)\b/i;

export type SignInProblem =
  /** Shown under the password box. */
  | { kind: "inline"; message: string; needsCode?: boolean }
  /** Registered on the website before opening day. Nothing is wrong and there is nothing to do. */
  | { kind: "held"; title: string; message: string }
  /** The account or this phone has been paused for a while. No countdown: the server sends no time. */
  | { kind: "paused"; title: string; message: string }
  /** No usable answer. Also covers a server fault, so it never claims the phone is offline. */
  | { kind: "unreachable"; title: string; message: string };

export function signInProblem(result: { message: string; code?: string }): SignInProblem {
  const m = getMessages().signIn;
  if (result.code === "prelaunch_hold") {
    const held = getMessages().account.session;
    return { kind: "held", title: held.heldTitle, message: held.held };
  }
  if (/not confirmed/i.test(result.message)) {
    return { kind: "inline", message: getMessages().account.session.confirmFirst, needsCode: true };
  }
  if (result.code === "rate_limited") {
    return { kind: "paused", title: m.tooManyTitle, message: m.waitMinute };
  }
  if (result.code === "locked_out") {
    return { kind: "paused", title: m.tooManyTitle, message: m.waitMinutes };
  }
  // The server's invalid_credentials code also covers other refusals (an
  // unconfirmed email, for one), so the message decides.
  if (result.code === "invalid_credentials" && /invalid (login credentials|email or password)/i.test(result.message)) {
    return { kind: "inline", message: m.incorrect };
  }
  // The server passes on its own connection failure word for word ("fetch failed").
  if (result.message === SIGN_IN_UNREACHABLE || SERVER_UNREACHABLE.test(result.message)) {
    return { kind: "unreachable", title: m.unreachableTitle, message: m.unreachable };
  }
  return { kind: "inline", message: result.message };
}

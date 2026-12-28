// Choosing a new password with a code from an email, start to finish in the app.
//
// The code opens a session, and it must not be the app's own: that would let the person into
// the app before the new password is saved, and keep it if they stopped halfway. So all of it
// runs on a client of its own, held in memory. The app is entered afterwards by the ordinary
// sign-in, where the lockout, the pre-launch hold and the authenticator step apply.
import { createResetClient, supabase } from "@/api/supabase";
import { getMessages } from "@/i18n/messages";
import { withTimeout } from "@/lib/with-timeout";
import { cleanCode, codeErrorMessage, isSignupCode, MIN_PASSWORD_LENGTH } from "./registration";
import type { ActionResult } from "./SessionProvider";

/**
 * Tells the reset email that the app asked, so it shows a code instead of the website's link.
 * Never opened. The same address as APP_RESET_MARK in web/lib/email/auth-templates.ts.
 */
export const APP_RESET_MARK = "https://www.oneledger.me/app-reset";

type Refusal = { code?: string; status?: number; message: string };
const limited = (error: Refusal) => error.status === 429 || /rate.?limit|too many/i.test(`${error.code ?? ""} ${error.message}`);
const words = () => getMessages().resetPassword;

/** Emails a code. The answer never says whether the address has an account. */
export async function requestPasswordReset(email: string): Promise<ActionResult> {
  const client = supabase;
  if (!client) return { ok: false, message: getMessages().account.session.notConfigured };
  try {
    const { error } = await withTimeout(() => client.auth.resetPasswordForEmail(email, { redirectTo: APP_RESET_MARK }));
    // Asked again within the minute: the code already sent still works. Only a real account is
    // refused this way, so saying so would tell who has one.
    if (!error || /only request this after/i.test(error.message)) return { ok: true };
    return { ok: false, message: limited(error) ? getMessages().registration.tooMany : words().sendFailed };
  } catch {
    return { ok: false, message: words().sendFailed };
  }
}

export type ResetOutcome =
  | { kind: "changed" }
  /** The account has an authenticator app; its code is needed before the password can change. */
  | { kind: "authenticator" }
  | { kind: "problem"; field: "code" | "password" | "authenticator" | "page"; message: string };

export type PasswordReset = {
  /** Checks the emailed code, then saves the password. Safe to call again after a problem. */
  finish(code: string, password: string): Promise<ResetOutcome>;
  /** Checks the authenticator code, then saves the password. */
  confirm(authenticatorCode: string, password: string): Promise<ResetOutcome>;
};

/** One reset for one address. A code works once, so an accepted one is remembered for the next try. */
export function startPasswordReset(email: string): PasswordReset {
  const client = createResetClient();
  let accepted: string | null = null;

  async function save(password: string): Promise<ResetOutcome> {
    const { error } = await withTimeout(() => client!.auth.updateUser({ password }));
    if (error) {
      if (error.code === "insufficient_aal") return { kind: "authenticator" };
      if (error.code === "same_password") return { kind: "problem", field: "password", message: words().samePassword };
      if (error.code === "weak_password") return { kind: "problem", field: "password", message: getMessages().registration.stronger(MIN_PASSWORD_LENGTH) };
      return { kind: "problem", field: "page", message: limited(error) ? getMessages().registration.tooMany : words().saveFailed };
    }
    // This session has done its job. Never worth waiting for: the password is already changed.
    void client!.auth.signOut({ scope: "local" }).catch(() => undefined);
    return { kind: "changed" };
  }

  /** A dropped connection or a slow server ends in words, never in a stuck button. */
  const guarded = async (run: () => Promise<ResetOutcome>): Promise<ResetOutcome> => {
    if (!client) return { kind: "problem", field: "page", message: getMessages().account.session.notConfigured };
    try { return await run(); } catch { return { kind: "problem", field: "page", message: words().saveFailed }; }
  };

  return {
    finish: (typed, password) => guarded(async () => {
      const token = cleanCode(typed);
      if (!isSignupCode(token)) return { kind: "problem", field: "code", message: getMessages().account.session.wholeCode };
      if (accepted !== token) {
        const { error } = await withTimeout(() => client!.auth.verifyOtp({ type: "recovery", email, token }));
        if (error) return { kind: "problem", field: "code", message: codeErrorMessage(error) };
        accepted = token;
      }
      return save(password);
    }),
    confirm: (code, password) => guarded(async () => {
      const { data, error } = await withTimeout(() => client!.auth.mfa.listFactors());
      const enrolled = data?.totp ?? [];
      if (error || !enrolled.length) return { kind: "problem", field: "page", message: words().saveFailed };
      // With a backup authenticator, the code may come from any of them. Only a wrong code moves on.
      for (const factor of enrolled) {
        const { error: refused } = await withTimeout(() => client!.auth.mfa.challengeAndVerify({ factorId: factor.id, code }));
        if (!refused) return save(password);
        if (refused.code !== "mfa_verification_failed") {
          return { kind: "problem", field: "authenticator", message: limited(refused) ? getMessages().account.session.rateLimited : getMessages().mfa.failed };
        }
      }
      return { kind: "problem", field: "authenticator", message: getMessages().account.session.noMatch };
    }),
  };
}

import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { signInWithPassword } from "@/api/mobile-api";
import { config } from "@/lib/config";
import { clearPendingSignup, savePendingSignup } from "./pending-signup";
import { cleanCode, registrationErrorMessage, SIGNUP_CODE_LENGTH, validateRegistration } from "./registration";
import { supabase } from "@/api/supabase";
import { armGreeting, endGreeting } from "@/features/brand/signin-greeting";
import { disablePush } from "@/features/push/push";
import { clearSenderPhotos } from "@/features/transfer-photos/cache";

export type ActionResult = { ok: true } | { ok: false; message: string; code?: string };
/** `needsCode`: the address must be confirmed with the emailed code before the account can be used. */
export type SignUpResult = { ok: true; needsCode: boolean } | { ok: false; message: string };

type SessionContextValue = {
  /** True until the stored session has been read on launch. */
  loading: boolean;
  session: Session | null;
  /** Signed in, but a second factor is enrolled and not yet verified. */
  mfaRequired: boolean;
  signIn(email: string, password: string): Promise<ActionResult>;
  /** Creates an account in the app. The server emails a code (and a link) to confirm the address. */
  signUp(email: string, password: string): Promise<SignUpResult>;
  /** Confirms the address with the emailed code; the session then arrives like a sign-in. */
  verifySignupCode(email: string, code: string): Promise<ActionResult>;
  resendSignupCode(email: string): Promise<ActionResult>;
  verifyMfa(code: string): Promise<ActionResult>;
  signOut(): Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

const NOT_CONFIGURED: ActionResult = {
  ok: false,
  message: "This build isn't connected to OneLedger yet.",
};

/** Whether the current session still owes a second factor (same rule as web). */
async function readMfaRequired(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.nextLevel === "aal2" && data.currentLevel !== "aal2";
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // Nothing to load when the build has no backend configured.
  const [loading, setLoading] = useState(supabase !== null);
  const [session, setSession] = useState<Session | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;

    (async () => {
      const { data } = await client.auth.getSession();
      const required = data.session ? await readMfaRequired() : false;
      if (!active) return;
      setSession(data.session);
      setMfaRequired(required);
      setLoading(false);
    })();

    const { data: listener } = client.auth.onAuthStateChange(
      (event, next) => {
        if (!active) return;
        setSession(next);
        if (event === "SIGNED_OUT") {
          clearSenderPhotos();
          setMfaRequired(false);
          endGreeting();
        }
      },
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      if (!supabase) return NOT_CONFIGURED;
      // Goes through the server so the account lockout and security emails
      // apply, then adopts the returned session locally.
      const result = await signInWithPassword(email, password);
      if (!result.ok) return result;

      // Set before adopting the session so the navigator never shows the
      // app for a moment to someone who still owes a second factor.
      setMfaRequired(result.mfaRequired);
      // Presentation only, and armed here alone: an explicit sign-in. Armed
      // before the session lands so Home finds it on first mount.
      armGreeting();
      const { error } = await supabase.auth.setSession({
        access_token: result.accessToken,
        refresh_token: result.refreshToken,
      });
      if (error) {
        endGreeting();
        setMfaRequired(false);
        return { ok: false, message: "Sign-in did not complete. Try again." };
      }
      return { ok: true };
    },
    [],
  );

  const signUp = useCallback(async (rawEmail: string, password: string): Promise<SignUpResult> => {
    if (!supabase) return { ok: false, message: "This build isn't connected to OneLedger yet." };
    const checked = validateRegistration(rawEmail, password);
    if (checked.emailError || checked.passwordError) return { ok: false, message: (checked.emailError ?? checked.passwordError)! };
    const { data, error } = await supabase.auth.signUp({
      email: checked.email,
      password,
      // The link in the same email lands on the web's confirm page; the code works in the app.
      options: config.apiBaseUrl ? { emailRedirectTo: `${config.apiBaseUrl}/auth/confirm` } : undefined,
    });
    if (error) return { ok: false, message: registrationErrorMessage(error.message) };
    // An address that already has an account comes back as a user with no identities, and no email is sent.
    if (data.user && (data.user.identities?.length ?? 1) === 0) {
      return { ok: false, message: "That address already has an account. Sign in instead." };
    }
    if (data.session) return { ok: true, needsCode: false };
    await savePendingSignup(checked.email);
    return { ok: true, needsCode: true };
  }, []);

  const verifySignupCode = useCallback(async (email: string, code: string): Promise<ActionResult> => {
    if (!supabase) return NOT_CONFIGURED;
    const token = cleanCode(code);
    if (token.length !== SIGNUP_CODE_LENGTH) return { ok: false, message: `Enter the ${SIGNUP_CODE_LENGTH}-digit code from the email.` };
    const { error } = await supabase.auth.verifyOtp({ type: "email", email, token });
    if (error) {
      return {
        ok: false,
        message: /expired/i.test(error.message) ? "That code has expired. Ask for a new one." : "That code didn't match. Check the email and try again.",
      };
    }
    await clearPendingSignup();
    // The session arrives through onAuthStateChange, exactly as after a sign-in.
    return { ok: true };
  }, []);

  const resendSignupCode = useCallback(async (email: string): Promise<ActionResult> => {
    if (!supabase) return NOT_CONFIGURED;
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: config.apiBaseUrl ? { emailRedirectTo: `${config.apiBaseUrl}/auth/confirm` } : undefined,
    });
    if (error) return { ok: false, message: registrationErrorMessage(error.message) };
    return { ok: true };
  }, []);

  const verifyMfa = useCallback(async (code: string): Promise<ActionResult> => {
    if (!supabase) return NOT_CONFIGURED;
    const { data: factors, error: listError } =
      await supabase.auth.mfa.listFactors();
    const enrolled = factors?.totp ?? [];
    if (listError || enrolled.length === 0) {
      return {
        ok: false,
        message: "Couldn't find your authenticator. Sign in again.",
      };
    }
    // With a backup authenticator, the code may come from any of them. Only a
    // wrong code moves on to the next; other errors (rate limit, network) stop.
    let verified = false;
    for (const factor of enrolled) {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code,
      });
      if (!error) { verified = true; break; }
      if (error.code !== "mfa_verification_failed") break;
    }
    if (!verified) {
      return { ok: false, message: "That code didn't match. Try again." };
    }
    setMfaRequired(await readMfaRequired());
    return { ok: true };
  }, []);

  const signOut = useCallback(async () => {
    // While still signed in: stop pushes to this phone for this account.
    await disablePush();
    // Local scope: ends this device's session only, like the web's sign out.
    await supabase?.auth.signOut({ scope: "local" });
    clearSenderPhotos();
    endGreeting();
    setSession(null);
    setMfaRequired(false);
  }, []);

  const value = useMemo(
    () => ({ loading, session, mfaRequired, signIn, signUp, verifySignupCode, resendSignupCode, verifyMfa, signOut }),
    [loading, session, mfaRequired, signIn, signUp, verifySignupCode, resendSignupCode, verifyMfa, signOut],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}

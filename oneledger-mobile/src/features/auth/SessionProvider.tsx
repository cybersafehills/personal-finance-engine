import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { getLocale } from "@/i18n/store";
import { signInWithPassword } from "@/api/mobile-api";
import { config } from "@/lib/config";
import { clearPendingSignup, savePendingSignup } from "./pending-signup";
import { cleanCode, codeErrorMessage, isSignupCode, registrationErrorMessage, validateRegistration } from "./registration";
import { supabase } from "@/api/supabase";
import { armGreeting, endGreeting } from "@/features/brand/signin-greeting";
import { clearStoredSession, leftoverRemoved, OFFLINE_START_WAIT_MS, readStoredSession, storedMfaRequired } from "./stored-session";
import { confirmLosing, removeAfterServerSignOut, removeOfflineData, unsentEntries } from "./offline-data";
import { clearLocalUserState } from "./sign-out-cleanup";
import { disablePush } from "@/features/push/push";
import { withTimeout } from "@/lib/with-timeout";
import { getMessages } from "@/i18n/messages";

/** Each remote step of signing out is given this long, then skipped. */
const SIGN_OUT_STEP_TIMEOUT_MS = 8_000;

export type ActionResult = { ok: true } | { ok: false; message: string; code?: string };
/** `needsCode`: the address must be confirmed with the emailed code before the account can be used. */
export type SignUpResult = { ok: true; needsCode: boolean } | { ok: false; message: string };

type SessionContextValue = {
  /** True until the stored session has been read on launch. */
  loading: boolean;
  startupError: string | null;
  retrySession(): void;
  session: Session | null;
  /** Opened with the session kept on this phone, because the server could not be reached. */
  openedOffline: boolean;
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

const notConfigured = (): ActionResult => ({
  ok: false,
  message: getMessages().account.session.notConfigured,
});

/** Whether the current session still owes a second factor (same rule as web). */
async function readMfaRequired(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data?.currentLevel || !data.nextLevel) {
    throw error ?? new Error("Could not check sign-in assurance");
  }
  return data.nextLevel === "aal2" && data.currentLevel !== "aal2";
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // Nothing to load when the build has no backend configured.
  const [loading, setLoading] = useState(supabase !== null);
  const [session, setSession] = useState<Session | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [openedOffline, setOpenedOffline] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  // Whose data is on this phone, for the clean-up when the session ends.
  const userRef = useRef<string | null>(null);
  useEffect(() => { if (session) userRef.current = session.user.id; }, [session]);

  // After Sign out, only a new sign-in may bring a session. Ending the old one can outlast the
  // time sign-out waits for it, and a late token refresh would otherwise show the account again.
  const signedOut = useRef(false);
  const expectSession = useCallback(async <T,>(request: () => Promise<T>, arrived: (result: T) => boolean): Promise<T> => {
    const before = signedOut.current;
    signedOut.current = false;
    let accepted = false;
    try {
      const result = await request();
      accepted = arrived(result);
      return result;
    } finally {
      if (!accepted && before) signedOut.current = true;
    }
  }, []);

  const retrySession = useCallback(() => {
    signedOut.current = false;
    setLoading(true);
    setStartupError(null);
    setRestoreAttempt((attempt) => attempt + 1);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;
    let restored = false;

    void (async () => {
      const stored = await readStoredSession(client);
      // A reinstall: the last person's saved codes and drafts are in the Keychain too.
      if (restoreAttempt === 0 && (await leftoverRemoved())) await clearLocalUserState();
      try {
        const result = await withTimeout(async () => {
          const { data, error } = await client.auth.getSession();
          if (error) throw error;
          const required = data.session ? await readMfaRequired() : false;
          return { session: data.session, required };
        }, stored ? OFFLINE_START_WAIT_MS : undefined);
        if (!active) return;
        // Publish only after assurance has been checked. A failed check must
        // never make the signed-in area available, even via an auth event.
        restored = true;
        setMfaRequired(result.required);
        setSession(result.session);
      } catch {
        // No answer in time, or a refusal. The client removes a refused session from this phone and
        // keeps any other, so what is stored now tells the two apart.
        const kept = stored ? await readStoredSession(client) : null;
        if (!active) return;
        try {
          if (kept) {
            const required = storedMfaRequired(kept);
            // The client goes on refreshing; its answer arrives through the listener below.
            restored = true;
            setMfaRequired(required);
            setOpenedOffline(true);
            setSession(kept);
            return;
          }
        } catch {
          // Its level can't be told: stay closed.
        }
        setSession(null);
        if (stored && !kept) {
          restored = true;
          setMfaRequired(false);
          await clearLocalUserState();
          await removeAfterServerSignOut(stored.user.id);
        } else {
          setStartupError(getMessages().account.session.restoreFailed);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    const { data: listener } = client.auth.onAuthStateChange(
      (event, next) => {
        if (!active || !restored) return;
        if (next && signedOut.current) return;
        // The client's own first look, found empty only because it had no connection.
        if (event === "INITIAL_SESSION" && !next) return;
        setOpenedOffline(false);
        setSession(next);
        if (event === "SIGNED_OUT") {
          setMfaRequired(false);
          // Also reached when the server ends the session (no sign-out tap).
          void clearLocalUserState();
          if (!signedOut.current && userRef.current) void removeAfterServerSignOut(userRef.current);
          userRef.current = null;
        }
      },
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [restoreAttempt]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      if (!supabase) return notConfigured();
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
      const client = supabase;
      const { error } = await expectSession(
        () => client.auth.setSession({ access_token: result.accessToken, refresh_token: result.refreshToken }),
        (adopted) => !adopted.error,
      );
      if (error) {
        endGreeting();
        setMfaRequired(false);
        return { ok: false, message: getMessages().account.session.incomplete };
      }
      return { ok: true };
    },
    [expectSession],
  );

  const signUp = useCallback(async (rawEmail: string, password: string): Promise<SignUpResult> => {
    if (!supabase) return { ok: false, message: getMessages().account.session.notConfigured };
    const checked = validateRegistration(rawEmail, password);
    if (checked.emailError || checked.passwordError) return { ok: false, message: (checked.emailError ?? checked.passwordError)! };
    const client = supabase;
    const { data, error } = await expectSession(() => client.auth.signUp({
      email: checked.email,
      password,
      // The link in the same email lands on the web's confirm page; the code works in the app.
      // `locale` chooses the language of the account emails.
      options: { data: { locale: getLocale() }, ...(config.apiBaseUrl ? { emailRedirectTo: `${config.apiBaseUrl}/auth/confirm` } : {}) },
    }), (created) => !!created.data.session);
    if (error) return { ok: false, message: registrationErrorMessage(error.message) };
    // An address that already has an account comes back the same way, and no email is sent. It gets the
    // same answer, as on the web: saying so would tell anyone who has an account. The code screen
    // tells everybody what to do when no email comes.
    if (data.session) return { ok: true, needsCode: false };
    await savePendingSignup(checked.email);
    return { ok: true, needsCode: true };
  }, [expectSession]);

  const verifySignupCode = useCallback(async (email: string, code: string): Promise<ActionResult> => {
    if (!supabase) return notConfigured();
    const token = cleanCode(code);
    if (!isSignupCode(token)) return { ok: false, message: getMessages().account.session.wholeCode };
    const client = supabase;
    const { error } = await expectSession(() => client.auth.verifyOtp({ type: "email", email, token }), (verified) => !verified.error);
    if (error) {
      return { ok: false, message: codeErrorMessage(error) };
    }
    await clearPendingSignup();
    // The session arrives through onAuthStateChange, exactly as after a sign-in.
    return { ok: true };
  }, [expectSession]);

  const resendSignupCode = useCallback(async (email: string): Promise<ActionResult> => {
    if (!supabase) return notConfigured();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: config.apiBaseUrl ? { emailRedirectTo: `${config.apiBaseUrl}/auth/confirm` } : undefined,
    });
    if (error) return { ok: false, message: registrationErrorMessage(error.message) };
    return { ok: true };
  }, []);

  const verifyMfa = useCallback(async (code: string): Promise<ActionResult> => {
    if (!supabase) return notConfigured();
    const { data: factors, error: listError } =
      await supabase.auth.mfa.listFactors();
    const enrolled = factors?.totp ?? [];
    if (listError || enrolled.length === 0) {
      return {
        ok: false,
        message: getMessages().account.session.noAuthenticator,
      };
    }
    // With a backup authenticator, the code may come from any of them. Only a
    // wrong code moves on to the next; other errors (rate limit, network) stop.
    let verified = false;
    let stopped = false;
    for (const factor of enrolled) {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code,
      });
      if (!error) { verified = true; break; }
      if (error.code !== "mfa_verification_failed") {
        const e = error as { code?: string; status?: number; name?: string };
        stopped = e.code === "over_request_rate_limit" || e.status === 429 || e.name === "AuthRetryableFetchError";
        break;
      }
    }
    if (!verified) {
      // A rate limit or a lost connection is not a wrong code; say which.
      return {
        ok: false,
        message: stopped ? getMessages().account.session.rateLimited : getMessages().account.session.noMatch,
      };
    }
    try {
      setMfaRequired(await withTimeout(() => readMfaRequired()));
    } catch {
      return { ok: false, message: getMessages().account.session.confirmFailed };
    }
    return { ok: true };
  }, []);

  const signOut = useCallback(async () => {
    // Entries still waiting to be sent exist only here. Leaving would lose them, so ask first.
    const userId = userRef.current;
    const unsent = userId ? await withTimeout(() => unsentEntries(userId), SIGN_OUT_STEP_TIMEOUT_MS).catch(() => null) : null;
    if (unsent && !(await confirmLosing(unsent))) return;
    signedOut.current = true;
    try {
      // While still signed in: stop pushes to this phone for this account.
      // Bounded, so a dead connection can never make sign-out hang.
      await withTimeout(() => disablePush(), SIGN_OUT_STEP_TIMEOUT_MS).catch(() => undefined);
      // Local scope: ends this device's session only, like the web's sign out.
      await withTimeout(async () => { await supabase?.auth.signOut({ scope: "local" }); }, SIGN_OUT_STEP_TIMEOUT_MS).catch(() => undefined);
    } finally {
      // Whatever happened above, this phone stops showing the account. Without a connection the
      // client keeps its session, which would sign the person back in at the next launch.
      if (supabase) await clearStoredSession(supabase).catch(() => undefined);
      await clearLocalUserState();
      setSession(null);
      setOpenedOffline(false);
      setMfaRequired(false);
      userRef.current = null;
    }
    // After the app has let go of it. Not counted means not agreed to: then it stays, encrypted.
    if (userId && unsent !== null) await removeOfflineData(userId, unsent);
  }, []);

  const value = useMemo(
    () => ({ loading, startupError, retrySession, session, openedOffline, mfaRequired, signIn, signUp, verifySignupCode, resendSignupCode, verifyMfa, signOut }),
    [loading, startupError, retrySession, session, openedOffline, mfaRequired, signIn, signUp, verifySignupCode, resendSignupCode, verifyMfa, signOut],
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

/** Optional identity for device-only preferences; never an authorization check. */
export function useSessionUserId(): string | null {
  return useContext(SessionContext)?.session?.user.id ?? null;
}

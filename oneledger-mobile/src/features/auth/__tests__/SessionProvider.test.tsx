import { act, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useEffect } from "react";
import { AUTH_TIMEOUT_MS } from "@/lib/with-timeout";

import { supabase } from "@/api/supabase";

import { endGreeting, getGreeting } from "@/features/brand/signin-greeting";

import { rememberDeletion } from "../offline-data";
import { SessionProvider, useSession } from "../SessionProvider";

const mockSignInWithPassword = jest.fn();
const mockDisablePush = jest.fn();
const order: string[] = [];

jest.mock("@/api/supabase", () => {
  const auth = {
    getSession: jest.fn(),
    setSession: jest.fn(),
    signOut: jest.fn(),
    signUp: jest.fn(),
    verifyOtp: jest.fn(),
    resend: jest.fn(),
    onAuthStateChange: jest.fn(),
    mfa: {
      getAuthenticatorAssuranceLevel: jest.fn(),
      listFactors: jest.fn(),
      challengeAndVerify: jest.fn(),
    },
  };
  return { supabase: { auth } };
});
jest.mock("@/api/mobile-api", () => ({
  signInWithPassword: (email: string, password: string) => mockSignInWithPassword(email, password),
}));
jest.mock("@/lib/device-store", () => { const m = new Map<string, string>(); return { deviceStore: { get: async (k: string) => m.get(k) ?? null, set: async (k: string, v: string) => { m.set(k, v); }, remove: async (k: string) => { m.delete(k); } } }; });
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://app.example.test" }, isConfigured: true }));
jest.mock("@/features/push/push", () => ({ disablePush: () => mockDisablePush(), releasePushToken: async () => undefined, clearShownNotifications: async () => undefined }));

const mockUnsent = jest.fn();
const mockDestroy = jest.fn();
jest.mock("@/offline/expo-db", () => ({ countUnsent: (id: string) => mockUnsent(id), destroyUserDatabase: (id: string, losing: number) => mockDestroy(id, losing) }));

const auth = (supabase as any).auth;
const SESSION = { access_token: "a", refresh_token: "r", user: { id: "u1", email: "me@example.com" } };

let ctx: ReturnType<typeof useSession>;
const publish = (value: ReturnType<typeof useSession>) => {
  ctx = value;
};
function Probe() {
  const value = useSession();
  // After every render, so tests always read the latest context.
  useEffect(() => publish(value));
  return null;
}
async function mountSession() {
  await render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  );
  await waitFor(() => expect(ctx.loading).toBe(false));
}

beforeEach(() => {
  order.length = 0;
  mockSignInWithPassword.mockReset();
  mockDisablePush.mockReset().mockImplementation(async () => {
    order.push("disablePush");
  });
  mockUnsent.mockReset().mockResolvedValue(0);
  mockDestroy.mockReset().mockResolvedValue(true);
  auth.getSession.mockReset().mockResolvedValue({ data: { session: null } });
  auth.setSession.mockReset().mockResolvedValue({ error: null });
  auth.signOut.mockReset().mockImplementation(async () => {
    order.push("signOut");
    return { error: null };
  });
  auth.onAuthStateChange.mockReset().mockReturnValue({ data: { subscription: { unsubscribe: jest.fn() } } });
  auth.mfa.getAuthenticatorAssuranceLevel
    .mockReset()
    .mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal1" } });
  auth.mfa.listFactors.mockReset().mockResolvedValue({ data: { totp: [{ id: "f1" }] }, error: null });
  auth.mfa.challengeAndVerify.mockReset().mockResolvedValue({ error: null });
});

describe("SessionProvider: launch", () => {
  it("recovers from rejected secure storage without exposing a session", async () => {
    auth.getSession.mockRejectedValueOnce(new Error("storage failure"));
    await mountSession();
    expect(ctx).toMatchObject({ session: null, loading: false });
    expect(ctx.startupError).toBeTruthy();

    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    await act(async () => ctx.retrySession());
    await waitFor(() => expect(ctx.loading).toBe(false));
    expect(ctx).toMatchObject({ session: SESSION, startupError: null });
  });

  it("treats a returned session error as a recoverable startup failure", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION }, error: new Error("refresh failed") });
    await mountSession();
    expect(ctx.session).toBeNull();
    expect(ctx.startupError).toBeTruthy();
    expect(auth.mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  });

  it.each([
    { data: null, error: new Error("assurance unavailable") },
    { data: null, error: null },
    { data: { currentLevel: null, nextLevel: null }, error: null },
  ])("keeps the app closed when assurance cannot be determined: %j", async (result) => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue(result);
    await mountSession();
    expect(ctx.session).toBeNull();
    expect(ctx.startupError).toBeTruthy();
    await act(async () => auth.onAuthStateChange.mock.calls[0][0]("INITIAL_SESSION", SESSION));
    expect(ctx.session).toBeNull();
  });

  it("can retry a rejected assurance check and still require MFA", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    auth.mfa.getAuthenticatorAssuranceLevel.mockRejectedValueOnce(new Error("read failed"));
    await mountSession();
    expect(ctx.session).toBeNull();
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal2" } });
    await act(async () => ctx.retrySession());
    await waitFor(() => expect(ctx.loading).toBe(false));
    expect(ctx).toMatchObject({ session: SESSION, startupError: null, mfaRequired: true });
  });

  it("ends a stalled restoration and ignores its late result after retry", async () => {
    jest.useFakeTimers();
    try {
      let finish!: (value: unknown) => void;
      auth.getSession.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
      await render(<SessionProvider><Probe /></SessionProvider>);
      expect(ctx.loading).toBe(true);
      await act(async () => { await jest.advanceTimersByTimeAsync(AUTH_TIMEOUT_MS); });
      expect(ctx).toMatchObject({ loading: false, session: null });
      expect(ctx.startupError).toBeTruthy();

      auth.getSession.mockResolvedValue({ data: { session: null } });
      await act(async () => ctx.retrySession());
      expect(ctx).toMatchObject({ loading: false, startupError: null, session: null });
      await act(async () => finish({ data: { session: SESSION } }));
      expect(ctx.session).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("starts signed out when nothing is stored", async () => {
    await mountSession();
    expect(ctx).toMatchObject({ session: null, mfaRequired: false });
  });

  it("restores a stored session", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    await mountSession();
    expect(ctx.session).toBe(SESSION);
    expect(ctx.mfaRequired).toBe(false);
  });

  it("still owes the second factor when the stored session never completed it", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal2" },
    });
    await mountSession();
    expect(ctx.mfaRequired).toBe(true);
  });

  it("does not ask again once the second factor was completed", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2", nextLevel: "aal2" },
    });
    await mountSession();
    expect(ctx.mfaRequired).toBe(false);
  });
});

describe("SessionProvider: signIn", () => {
  it("signs in through the server, then adopts the returned session", async () => {
    mockSignInWithPassword.mockResolvedValue({
      ok: true,
      accessToken: "acc",
      refreshToken: "ref",
      mfaRequired: false,
    });
    await mountSession();
    let result: Awaited<ReturnType<typeof ctx.signIn>> | undefined;
    await act(async () => {
      result = await ctx.signIn("me@example.com", "pw");
    });
    expect(result).toEqual({ ok: true });
    expect(mockSignInWithPassword).toHaveBeenCalledWith("me@example.com", "pw");
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: "acc", refresh_token: "ref" });
    expect(ctx.mfaRequired).toBe(false);
  });

  it("remembers that a second factor is owed", async () => {
    mockSignInWithPassword.mockResolvedValue({
      ok: true,
      accessToken: "acc",
      refreshToken: "ref",
      mfaRequired: true,
    });
    await mountSession();
    await act(async () => {
      await ctx.signIn("me@example.com", "pw");
    });
    expect(ctx.mfaRequired).toBe(true);
  });

  it("passes the server's message through and adopts nothing when sign-in is refused", async () => {
    mockSignInWithPassword.mockResolvedValue({ ok: false, message: "Too many attempts. Try again later." });
    await mountSession();
    let result: Awaited<ReturnType<typeof ctx.signIn>> | undefined;
    await act(async () => {
      result = await ctx.signIn("me@example.com", "pw");
    });
    expect(result).toEqual({ ok: false, message: "Too many attempts. Try again later." });
    expect(auth.setSession).not.toHaveBeenCalled();
    expect(ctx.mfaRequired).toBe(false);
  });

  it("reports an incomplete sign-in when the session cannot be adopted, and owes no factor", async () => {
    mockSignInWithPassword.mockResolvedValue({
      ok: true,
      accessToken: "acc",
      refreshToken: "ref",
      mfaRequired: true,
    });
    auth.setSession.mockResolvedValue({ error: { message: "bad token" } });
    await mountSession();
    let result: Awaited<ReturnType<typeof ctx.signIn>> | undefined;
    await act(async () => {
      result = await ctx.signIn("me@example.com", "pw");
    });
    expect(result).toEqual({ ok: false, message: "Sign-in did not complete. Try again." });
    expect(ctx.mfaRequired).toBe(false);
  });
});

describe("SessionProvider: verifyMfa", () => {
  it("verifies the code against the enrolled authenticator", async () => {
    await mountSession();
    let result: Awaited<ReturnType<typeof ctx.verifyMfa>> | undefined;
    await act(async () => {
      result = await ctx.verifyMfa("123456");
    });
    expect(result).toEqual({ ok: true });
    expect(auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "f1", code: "123456" });
  });

  it("clears the owed factor once the session reaches the second level", async () => {
    mockSignInWithPassword.mockResolvedValue({ ok: true, accessToken: "a", refreshToken: "r", mfaRequired: true });
    await mountSession();
    await act(async () => {
      await ctx.signIn("me@example.com", "pw");
    });
    expect(ctx.mfaRequired).toBe(true);

    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2", nextLevel: "aal2" },
    });
    await act(async () => {
      await ctx.verifyMfa("123456");
    });
    expect(ctx.mfaRequired).toBe(false);
  });

  it("adopts the refreshed second-level session the database will accept", async () => {
    // The database refuses a first-level token once an authenticator is verified, so the
    // app must carry the new token that challengeAndVerify stores and announces.
    auth.getSession.mockResolvedValue({ data: { session: { ...SESSION, access_token: "aal1-token" } } });
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal2" } });
    await mountSession();
    expect(ctx).toMatchObject({ mfaRequired: true });
    expect(ctx.session?.access_token).toBe("aal1-token");

    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal2", nextLevel: "aal2" } });
    await act(async () => {
      await ctx.verifyMfa("123456");
      await auth.onAuthStateChange.mock.calls[0][0]("MFA_CHALLENGE_VERIFIED", { ...SESSION, access_token: "aal2-token" });
    });
    expect(ctx.mfaRequired).toBe(false);
    expect(ctx.session?.access_token).toBe("aal2-token");
  });

  it("explains a wrong code without leaking the server error", async () => {
    auth.mfa.challengeAndVerify.mockResolvedValue({ error: { message: "Invalid TOTP code entered" } });
    await mountSession();
    let result: Awaited<ReturnType<typeof ctx.verifyMfa>> | undefined;
    await act(async () => {
      result = await ctx.verifyMfa("000000");
    });
    expect(result).toEqual({ ok: false, message: "That code didn't match. Try again." });
  });

  it("accepts a code from a backup authenticator", async () => {
    auth.mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: "f1" }, { id: "f2" }] }, error: null });
    auth.mfa.challengeAndVerify
      .mockResolvedValueOnce({ error: { code: "mfa_verification_failed", message: "x" } })
      .mockResolvedValueOnce({ error: null });
    await mountSession();
    let result: Awaited<ReturnType<typeof ctx.verifyMfa>> | undefined;
    await act(async () => { result = await ctx.verifyMfa("123456"); });
    expect(result).toEqual({ ok: true });
    expect(auth.mfa.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: "f2", code: "123456" });
  });

  it("stops at an error other than a wrong code", async () => {
    auth.mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: "f1" }, { id: "f2" }] }, error: null });
    auth.mfa.challengeAndVerify.mockResolvedValue({ error: { code: "over_request_rate_limit", message: "x" } });
    await mountSession();
    let result: Awaited<ReturnType<typeof ctx.verifyMfa>> | undefined;
    await act(async () => { result = await ctx.verifyMfa("123456"); });
    expect(auth.mfa.challengeAndVerify).toHaveBeenCalledTimes(1);
    // A rate limit is not a wrong code.
    expect(result).toEqual({ ok: false, message: "Couldn't verify the code right now. Wait a moment and try again." });
  });

  it("asks to sign in again when no authenticator can be found", async () => {
    auth.mfa.listFactors.mockResolvedValue({ data: { totp: [] }, error: null });
    await mountSession();
    let result: Awaited<ReturnType<typeof ctx.verifyMfa>> | undefined;
    await act(async () => {
      result = await ctx.verifyMfa("123456");
    });
    expect(result).toEqual({ ok: false, message: "Couldn't find your authenticator. Sign in again." });
    expect(auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });
});

describe("SessionProvider: signOut", () => {
  it("stops pushes first, then ends this device's session only", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    await mountSession();
    expect(ctx.session).toBe(SESSION);

    await act(async () => {
      await ctx.signOut();
    });

    expect(order).toEqual(["disablePush", "signOut"]);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(ctx.session).toBeNull();
    expect(ctx.mfaRequired).toBe(false);
  });
});

describe("SessionProvider: the welcome-back greeting is armed by explicit sign-in only", () => {
  const signInOk = { ok: true, accessToken: "a", refreshToken: "r", mfaRequired: false };
  beforeEach(endGreeting);

  it("not by restoring a stored session, nor by a token refresh", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    await mountSession();
    const onChange = auth.onAuthStateChange.mock.calls[0][0];
    await act(async () => {
      onChange("SIGNED_IN", SESSION);
      onChange("TOKEN_REFRESHED", SESSION);
    });
    expect(getGreeting()).toBe("idle");
  });

  it("by a successful sign-in, and cleared by sign-out", async () => {
    mockSignInWithPassword.mockResolvedValue(signInOk);
    await mountSession();
    await act(() => ctx.signIn("me@example.com", "pw"));
    expect(getGreeting()).toBe("pending");
    await act(() => ctx.signOut());
    expect(getGreeting()).toBe("idle");
  });

  it("cleared when the session ends for any other reason (account switch)", async () => {
    mockSignInWithPassword.mockResolvedValue(signInOk);
    await mountSession();
    await act(() => ctx.signIn("me@example.com", "pw"));
    await act(async () => auth.onAuthStateChange.mock.calls[0][0]("SIGNED_OUT", null));
    expect(getGreeting()).toBe("idle");
  });

  it("not when sign-in fails, at the server or when adopting the session", async () => {
    await mountSession();
    mockSignInWithPassword.mockResolvedValue({ ok: false, message: "no" });
    await act(() => ctx.signIn("me@example.com", "pw"));
    expect(getGreeting()).toBe("idle");
    mockSignInWithPassword.mockResolvedValue(signInOk);
    auth.setSession.mockResolvedValue({ error: new Error("bad") });
    await act(() => ctx.signIn("me@example.com", "pw"));
    expect(getGreeting()).toBe("idle");
  });
});

describe("SessionProvider: creating an account", () => {
  beforeEach(() => {
    auth.signUp.mockReset();
    auth.verifyOtp.mockReset();
    auth.resend.mockReset();
  });

  it("signs up with a cleaned email, and asks for the emailed code", async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: "n1", identities: [{}] }, session: null }, error: null });
    await mountSession();
    let result: unknown;
    await act(async () => { result = await ctx.signUp("  New@Example.com ", "abcd1234"); });
    expect(result).toEqual({ ok: true, needsCode: true });
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "new@example.com",
      password: "abcd1234",
      options: { data: { locale: "en" }, emailRedirectTo: "https://app.example.test/auth/confirm" },
    });
  });

  it("refuses a weak password without asking the server", async () => {
    await mountSession();
    let result: unknown;
    await act(async () => { result = await ctx.signUp("a@b.co", "short"); });
    expect(result).toMatchObject({ ok: false });
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("answers the same whether or not the address already has an account", async () => {
    await mountSession();
    const answers: unknown[] = [];
    for (const identities of [[], [{}]]) {
      auth.signUp.mockResolvedValue({ data: { user: { id: "x", identities }, session: null }, error: null });
      await act(async () => { answers.push(await ctx.signUp("old@example.com", "abcd1234")); });
    }
    expect(answers).toEqual([{ ok: true, needsCode: true }, { ok: true, needsCode: true }]);
  });

  it("needs no code when the server returns a session straight away", async () => {
    auth.signUp.mockResolvedValue({ data: { user: { id: "n", identities: [{}] }, session: SESSION }, error: null });
    await mountSession();
    let result: unknown;
    await act(async () => { result = await ctx.signUp("a@b.co", "abcd1234"); });
    expect(result).toEqual({ ok: true, needsCode: false });
  });

  it("confirms the address with the 6-digit code", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    await mountSession();
    let result: unknown;
    await act(async () => { result = await ctx.verifySignupCode("a@b.co", "123 456"); });
    expect(result).toEqual({ ok: true });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "email", email: "a@b.co", token: "123456" });
  });

  it("confirms the address with an 8-digit code, whole", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    await mountSession();
    let result: unknown;
    await act(async () => { result = await ctx.verifySignupCode("a@b.co", "1234 5678"); });
    expect(result).toEqual({ ok: true });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "email", email: "a@b.co", token: "12345678" });
  });

  it("does not ask the server about a code of the wrong length", async () => {
    await mountSession();
    let result: unknown;
    await act(async () => { result = await ctx.verifySignupCode("a@b.co", "1234"); });
    expect(result).toEqual({ ok: false, message: "Enter the whole code from the email." });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("says a refused code may be wrong, not only expired", async () => {
    await mountSession();
    // The server's one answer for both a wrong code and an old one.
    auth.verifyOtp.mockResolvedValueOnce({ error: { code: "otp_expired", message: "Token has expired or is invalid" } });
    let result: any;
    await act(async () => { result = await ctx.verifySignupCode("a@b.co", "123456"); });
    expect(result).toEqual({ ok: false, message: "That code is wrong or has expired. Check it, or ask for a new one." });
  });

  it("asks for a new code", async () => {
    auth.resend.mockResolvedValue({ error: null });
    await mountSession();
    await act(async () => { await ctx.resendSignupCode("a@b.co"); });
    expect(auth.resend).toHaveBeenCalledWith({ type: "signup", email: "a@b.co", options: { emailRedirectTo: "https://app.example.test/auth/confirm" } });
  });
});

describe("SessionProvider: signOut never strands the person", () => {
  it("still ends the local session when stopping pushes fails", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    await mountSession();
    mockDisablePush.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { await ctx.signOut(); });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(ctx.session).toBeNull();
  });

  it("still signs out locally when the server call throws", async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    await mountSession();
    auth.signOut.mockRejectedValueOnce(new Error("boom"));
    await act(async () => { await ctx.signOut(); });
    expect(ctx.session).toBeNull();
  });

  it("does not hang when the push cleanup never answers", async () => {
    jest.useFakeTimers();
    try {
      auth.getSession.mockResolvedValue({ data: { session: SESSION } });
      await mountSession();
      mockDisablePush.mockImplementationOnce(() => new Promise(() => undefined));
      let done = false;
      const pending = ctx.signOut().then(() => { done = true; });
      await act(async () => { await jest.advanceTimersByTimeAsync(9_000); });
      await pending;
      expect(done).toBe(true);
      expect(auth.signOut).toHaveBeenCalled();
      expect(ctx.session).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("SessionProvider: after Sign out, only a new sign-in brings a session", () => {
  const NEXT = { access_token: "n", refresh_token: "n", user: { id: "u2", email: "next@example.com" } };
  const announce = (event: string, session: unknown) => act(async () => auth.onAuthStateChange.mock.calls[0][0](event, session));

  // The phone was offline: sign-out stops waiting while the old session is still being ended.
  async function signOutThatTimesOut() {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    await mountSession();
    auth.signOut.mockImplementationOnce(() => new Promise(() => undefined));
    jest.useFakeTimers();
    try {
      const pending = ctx.signOut();
      await act(async () => { await jest.advanceTimersByTimeAsync(9_000); });
      await act(async () => { await pending; });
    } finally {
      jest.useRealTimers();
    }
    expect(ctx.session).toBeNull();
  }

  it("ignores a late refresh of the old session", async () => {
    await signOutThatTimesOut();
    await announce("TOKEN_REFRESHED", SESSION);
    expect(ctx.session).toBeNull();
    await announce("SIGNED_OUT", null);
    expect(ctx.session).toBeNull();
  });

  it("takes the session of a new sign-in, and its refreshes", async () => {
    await signOutThatTimesOut();
    mockSignInWithPassword.mockResolvedValue({ ok: true, accessToken: "n", refreshToken: "n", mfaRequired: false });
    auth.setSession.mockImplementationOnce(async () => { auth.onAuthStateChange.mock.calls[0][0]("SIGNED_IN", NEXT); return { error: null }; });
    await act(async () => { await ctx.signIn("next@example.com", "pw"); });
    expect(ctx.session).toBe(NEXT);
    const refreshed = { ...NEXT, access_token: "n2" };
    await announce("TOKEN_REFRESHED", refreshed);
    expect(ctx.session).toBe(refreshed);
  });

  it("takes the session of a confirmed sign-up code", async () => {
    await signOutThatTimesOut();
    auth.verifyOtp.mockReset().mockImplementationOnce(async () => { auth.onAuthStateChange.mock.calls[0][0]("SIGNED_IN", NEXT); return { error: null }; });
    await act(async () => { await ctx.verifySignupCode("next@example.com", "123456"); });
    expect(ctx.session).toBe(NEXT);
  });

  it("takes the session of a sign-up that needs no code", async () => {
    await signOutThatTimesOut();
    auth.signUp.mockReset().mockImplementationOnce(async () => {
      auth.onAuthStateChange.mock.calls[0][0]("SIGNED_IN", NEXT);
      return { data: { user: { id: "u2", identities: [{}] }, session: NEXT }, error: null };
    });
    await act(async () => { await ctx.signUp("next@example.com", "abcd1234"); });
    expect(ctx.session).toBe(NEXT);
  });

  it("still ignores the old session after a wrong password, a wrong code, or a sign-up awaiting its code", async () => {
    await signOutThatTimesOut();
    mockSignInWithPassword.mockResolvedValue({ ok: false, message: "no" });
    await act(async () => { await ctx.signIn("me@example.com", "pw"); });
    await announce("TOKEN_REFRESHED", SESSION);
    expect(ctx.session).toBeNull();
    auth.verifyOtp.mockReset().mockResolvedValue({ error: { code: "otp_expired", message: "x" } });
    await act(async () => { await ctx.verifySignupCode("me@example.com", "123456"); });
    await announce("TOKEN_REFRESHED", SESSION);
    expect(ctx.session).toBeNull();
    auth.signUp.mockReset().mockResolvedValue({ data: { user: { id: "n", identities: [{}] }, session: null }, error: null });
    await act(async () => { await ctx.signUp("new@example.com", "abcd1234"); });
    await announce("TOKEN_REFRESHED", SESSION);
    expect(ctx.session).toBeNull();
  });
});

describe("SessionProvider: the offline copy on this phone", () => {
  const signedIn = async () => {
    auth.getSession.mockResolvedValue({ data: { session: SESSION } });
    await mountSession();
  };
  const serverEnds = () => act(async () => { auth.onAuthStateChange.mock.calls[0][0]("SIGNED_OUT", null); });
  let alert: jest.SpyInstance;
  beforeEach(() => { alert = jest.spyOn(Alert, "alert").mockImplementation(() => {}); });
  afterEach(() => alert.mockRestore());
  const answer = (label: string) => act(async () => {
    const buttons = alert.mock.calls[0][2] as { text: string; onPress(): void }[];
    buttons.find((b) => b.text === label)!.onPress();
  });

  it("goes with a sign-out, without a question when nothing is waiting", async () => {
    await signedIn();
    await act(async () => ctx.signOut());
    expect(alert).not.toHaveBeenCalled();
    expect(ctx.session).toBeNull();
    expect(mockDestroy.mock.calls).toEqual([["u1", 0]]);
  });

  it("warns when entries are waiting, and staying changes nothing", async () => {
    mockUnsent.mockResolvedValue(2);
    await signedIn();
    let done!: Promise<void>;
    await act(async () => { done = ctx.signOut(); });
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(alert.mock.calls[0][1]).toMatch(/^2 entries are saved only on this phone/);
    await answer("Stay signed in");
    await act(async () => done);
    expect(ctx.session).toBe(SESSION);
    expect(order).toEqual([]);
    expect(mockDestroy).not.toHaveBeenCalled();
  });

  it("signs out and removes them once the person agrees", async () => {
    mockUnsent.mockResolvedValue(1);
    await signedIn();
    let done!: Promise<void>;
    await act(async () => { done = ctx.signOut(); });
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    await answer("Sign out and lose them");
    await act(async () => done);
    expect(ctx.session).toBeNull();
    expect(mockDestroy.mock.calls).toEqual([["u1", 1]]);
  });

  it("is kept when what is waiting can't be counted, and signing out still works", async () => {
    mockUnsent.mockRejectedValue(new Error("unreadable"));
    await signedIn();
    await act(async () => ctx.signOut());
    expect(ctx.session).toBeNull();
    expect(mockDestroy).not.toHaveBeenCalled();
  });

  it("when the server ends the session, goes only if nothing is waiting", async () => {
    await signedIn();
    await serverEnds();
    await waitFor(() => expect(mockDestroy.mock.calls).toEqual([["u1", 0]]));
  });

  // Unsent entries are kept either way: a deletion cancelled on the website leaves a stale date here.
  it.each([["passed", -1000, 0], ["not come", 86_400_000, 0]])(
    "when the server ends the session and the deletion date has %s", async (_when, offset, losing) => {
      await rememberDeletion("u1", new Date(Date.now() + offset).toISOString());
      await signedIn();
      await serverEnds();
      await waitFor(() => expect(mockDestroy.mock.calls).toEqual([["u1", losing]]));
      await rememberDeletion("u1", null);
    });
});

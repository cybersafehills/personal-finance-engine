import { parseSignInResponse, signInWithPassword } from "../mobile-api";
import { AUTH_TIMEOUT_MS } from "@/lib/with-timeout";
import { SIGN_IN_UNREACHABLE } from "@/features/auth/sign-in-problem";

jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://app.example.test" } }));
jest.mock("@/api/supabase", () => ({ supabase: null }));

describe("parseSignInResponse", () => {
  it("accepts a well-formed success", () => {
    expect(
      parseSignInResponse(200, {
        ok: true,
        access_token: "a",
        refresh_token: "r",
        mfa_required: true,
      }),
    ).toEqual({ ok: true, accessToken: "a", refreshToken: "r", mfaRequired: true });
  });

  it("defaults mfaRequired to false", () => {
    const result = parseSignInResponse(200, {
      ok: true,
      access_token: "a",
      refresh_token: "r",
    });
    expect(result).toMatchObject({ ok: true, mfaRequired: false });
  });

  it("rejects a 200 without tokens", () => {
    expect(parseSignInResponse(200, { ok: true }).ok).toBe(false);
  });

  it("passes the server's message through on failure", () => {
    expect(
      parseSignInResponse(429, {
        ok: false,
        error: "locked_out",
        message: "Too many attempts. Try again in a few minutes.",
      }),
    ).toEqual({ ok: false, message: "Too many attempts. Try again in a few minutes.", code: "locked_out" });
  });

  it("explains a dark endpoint and survives a non-JSON body", () => {
    expect(parseSignInResponse(404, null)).toEqual({
      ok: false,
      message: "Sign-in from the app isn't available yet.",
    });
    expect(parseSignInResponse(502, null).ok).toBe(false);
  });
});

describe("password sign-in transport", () => {
  const originalFetch = global.fetch;
  const mockFetch = jest.fn();
  beforeEach(() => {
    jest.useFakeTimers();
    mockFetch.mockReset();
    global.fetch = mockFetch;
  });
  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
  });
  const success = { ok: true, access_token: "a", refresh_token: "r", mfa_required: true };

  it("passes credentials and preserves the server's MFA requirement", async () => {
    mockFetch.mockResolvedValue({ status: 200, json: async () => success });
    expect(await signInWithPassword("a@example.test", "password")).toEqual({ ok: true, accessToken: "a", refreshToken: "r", mfaRequired: true });
    expect(mockFetch).toHaveBeenCalledWith("https://app.example.test/api/mobile/auth/sign-in", expect.objectContaining({
      method: "POST", body: JSON.stringify({ email: "a@example.test", password: "password" }), signal: expect.any(AbortSignal),
    }));
    expect(jest.getTimerCount()).toBe(0);
  });

  it("bounds a stalled request even when the transport ignores abort, then allows a fresh attempt", async () => {
    mockFetch.mockImplementationOnce(() => new Promise(() => {}));
    const pending = signInWithPassword("a@example.test", "password");
    await jest.advanceTimersByTimeAsync(AUTH_TIMEOUT_MS);
    expect(await pending).toEqual({ ok: false, message: SIGN_IN_UNREACHABLE });
    expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true);
    mockFetch.mockResolvedValue({ status: 200, json: async () => success });
    expect(await signInWithPassword("a@example.test", "password")).toMatchObject({ ok: true });
    expect(mockFetch.mock.calls[1][1].signal.aborted).toBe(false);
  });

  it("also bounds a stalled response body", async () => {
    mockFetch.mockResolvedValue({ status: 200, json: () => new Promise(() => {}) });
    const pending = signInWithPassword("a@example.test", "password");
    await jest.advanceTimersByTimeAsync(AUTH_TIMEOUT_MS);
    expect(await pending).toEqual({ ok: false, message: SIGN_IN_UNREACHABLE });
  });

  it("handles network rejection and an invalid JSON error page", async () => {
    mockFetch.mockRejectedValueOnce(new Error("network failure"));
    expect(await signInWithPassword("a@example.test", "password")).toEqual({ ok: false, message: SIGN_IN_UNREACHABLE });
    mockFetch.mockResolvedValueOnce({ status: 502, json: async () => { throw new Error("invalid JSON"); } });
    expect(await signInWithPassword("a@example.test", "password")).toEqual({ ok: false, message: SIGN_IN_UNREACHABLE });
    expect(jest.getTimerCount()).toBe(0);
  });
});

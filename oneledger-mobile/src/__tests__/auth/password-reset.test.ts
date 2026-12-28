import { readFileSync } from "node:fs";
import { join } from "node:path";

import { APP_RESET_MARK, requestPasswordReset, startPasswordReset } from "@/features/auth/password-reset";

const mockApp = { resetPasswordForEmail: jest.fn(), verifyOtp: jest.fn(), updateUser: jest.fn() };
const mockReset = {
  verifyOtp: jest.fn(), updateUser: jest.fn(), signOut: jest.fn(),
  mfa: { listFactors: jest.fn(), challengeAndVerify: jest.fn() },
};
jest.mock("@/api/supabase", () => ({
  supabase: { get auth() { return mockApp; } },
  createResetClient: () => ({ auth: mockReset }),
}));

const ok = { data: {}, error: null };
const refused = (code: string, status = 400, message = code) => ({ data: null, error: { code, status, message } });

beforeEach(() => {
  [...Object.values(mockApp), mockReset.verifyOtp, mockReset.updateUser, mockReset.signOut, mockReset.mfa.listFactors, mockReset.mfa.challengeAndVerify].forEach((m) => m.mockReset().mockResolvedValue(ok));
});

describe("asking for the code", () => {
  it("says the app asked, with the mark the email looks for", async () => {
    expect(await requestPasswordReset("me@example.com")).toEqual({ ok: true });
    expect(mockApp.resetPasswordForEmail).toHaveBeenCalledWith("me@example.com", { redirectTo: APP_RESET_MARK });
    // Three copies of one address: the app, the email's source, and the email itself.
    const repo = join(__dirname, "../../../..");
    expect(readFileSync(join(repo, "web/lib/email/auth-templates.ts"), "utf8")).toContain(`APP_RESET_MARK = "${APP_RESET_MARK}"`);
    expect(readFileSync(join(repo, "supabase/templates/recovery.html"), "utf8")).toContain(`eq (print .RedirectTo) "${APP_RESET_MARK}"`);
  });

  it("doesn't give away an account when asked twice within a minute", async () => {
    mockApp.resetPasswordForEmail.mockResolvedValue(refused("over_email_send_rate_limit", 429, "For security purposes, you can only request this after 59 seconds."));
    expect(await requestPasswordReset("me@example.com")).toEqual({ ok: true });
  });

  it("explains a real limit and a lost connection", async () => {
    mockApp.resetPasswordForEmail.mockResolvedValueOnce(refused("over_email_send_rate_limit", 429, "email rate limit exceeded"));
    expect(await requestPasswordReset("me@example.com")).toEqual({ ok: false, message: "Too many attempts. Wait a minute, then try again." });
    mockApp.resetPasswordForEmail.mockRejectedValueOnce(new Error("Network request failed"));
    expect(await requestPasswordReset("me@example.com")).toEqual({ ok: false, message: "Couldn't send the code. Check your connection and try again." });
  });
});

describe("choosing the new password", () => {
  it("works on its own client, never the app's session", async () => {
    expect(await startPasswordReset("me@example.com").finish("123 456", "Better2pass")).toEqual({ kind: "changed" });
    expect(mockReset.verifyOtp).toHaveBeenCalledWith({ type: "recovery", email: "me@example.com", token: "123456" });
    expect(mockReset.updateUser).toHaveBeenCalledWith({ password: "Better2pass" });
    expect(mockReset.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mockApp.verifyOtp).not.toHaveBeenCalled();
    expect(mockApp.updateUser).not.toHaveBeenCalled();
  });

  it("changes nothing on a wrong code", async () => {
    mockReset.verifyOtp.mockResolvedValue(refused("otp_expired", 403, "Token has expired or is invalid"));
    expect(await startPasswordReset("me@example.com").finish("123456", "Better2pass")).toMatchObject({ kind: "problem", field: "code" });
    expect(mockReset.updateUser).not.toHaveBeenCalled();
  });

  it("uses the code once, and lets the password be tried again", async () => {
    mockReset.updateUser.mockResolvedValueOnce(refused("same_password", 422));
    const reset = startPasswordReset("me@example.com");
    expect(await reset.finish("123456", "Same1pass")).toMatchObject({ kind: "problem", field: "password" });
    expect(await reset.finish("123456", "Better2pass")).toEqual({ kind: "changed" });
    expect(mockReset.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it("asks for the authenticator code when the account has one, and accepts a backup authenticator", async () => {
    mockReset.updateUser.mockResolvedValueOnce(refused("insufficient_aal", 401));
    mockReset.mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: "a" }, { id: "b" }] }, error: null });
    mockReset.mfa.challengeAndVerify.mockResolvedValueOnce(refused("mfa_verification_failed", 422));
    const reset = startPasswordReset("me@example.com");
    expect(await reset.finish("123456", "Better2pass")).toEqual({ kind: "authenticator" });
    expect(await reset.confirm("654321", "Better2pass")).toEqual({ kind: "changed" });
    expect(mockReset.mfa.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: "b", code: "654321" });
  });

  it("never saves on a wrong authenticator code", async () => {
    mockReset.mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: "a" }] }, error: null });
    mockReset.mfa.challengeAndVerify.mockResolvedValue(refused("mfa_verification_failed", 422));
    expect(await startPasswordReset("me@example.com").confirm("000000", "Better2pass")).toMatchObject({ kind: "problem", field: "authenticator" });
    expect(mockReset.updateUser).not.toHaveBeenCalled();
  });
});

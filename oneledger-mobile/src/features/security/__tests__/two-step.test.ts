import { finishEnrollment, loadSecurity, removeAuthenticator, signOutOtherDevices, startEnrollment } from "@/features/security/two-step";

const mockAuth = {
  getUser: jest.fn(),
  refreshSession: jest.fn(),
  signOut: jest.fn(),
  mfa: { listFactors: jest.fn(), enroll: jest.fn(), unenroll: jest.fn(), challengeAndVerify: jest.fn() },
};
jest.mock("@/api/supabase", () => ({ get supabase() { return { auth: mockAuth }; } }));

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.getUser.mockResolvedValue({ data: { user: { email: "me@example.com", created_at: "2026-01-01T00:00:00Z" } }, error: null });
  mockAuth.mfa.listFactors.mockResolvedValue({ data: { all: [], totp: [] }, error: null });
  mockAuth.mfa.enroll.mockResolvedValue({ data: { id: "n", totp: { uri: "otpauth://totp/x", secret: "ABC" } }, error: null });
  mockAuth.mfa.unenroll.mockResolvedValue({ error: null });
  mockAuth.refreshSession.mockResolvedValue({});
});

describe("two-step", () => {
  it("never reports two-step as off when it could not be read", async () => {
    mockAuth.mfa.listFactors.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(loadSecurity()).rejects.toThrow();
  });

  it("clears only a half-finished setup with the same name", async () => {
    mockAuth.mfa.listFactors.mockResolvedValue({ data: { all: [
      { id: "stale", status: "unverified", friendly_name: "Phone" },
      { id: "other", status: "unverified", friendly_name: "Tablet" },
      { id: "live", status: "verified", friendly_name: "Phone" },
    ], totp: [] }, error: null });
    expect(await startEnrollment(" Phone ")).toEqual({ ok: true, factorId: "n", uri: "otpauth://totp/x", secret: "ABC" });
    expect(mockAuth.mfa.unenroll.mock.calls).toEqual([[{ factorId: "stale" }]]);
    expect(mockAuth.mfa.enroll).toHaveBeenCalledWith({ factorType: "totp", friendlyName: "Phone", issuer: "OneLedger" });
  });

  it("explains a taken name and a wrong code", async () => {
    mockAuth.mfa.enroll.mockResolvedValue({ data: null, error: { message: "A factor with the friendly name already exists" } });
    expect(await startEnrollment("Phone")).toMatchObject({ ok: false, message: expect.stringMatching(/another name/) });
    mockAuth.mfa.challengeAndVerify.mockResolvedValue({ error: { message: "bad" } });
    expect(await finishEnrollment("n", "000000")).toMatchObject({ ok: false });
  });

  it("refreshes the session after a removal, and not after a refusal", async () => {
    expect(await removeAuthenticator("a")).toEqual({ ok: true });
    expect(mockAuth.refreshSession).toHaveBeenCalledTimes(1);
    mockAuth.mfa.unenroll.mockResolvedValue({ error: { message: "aal2 required" } });
    expect(await removeAuthenticator("a")).toMatchObject({ ok: false });
    expect(mockAuth.refreshSession).toHaveBeenCalledTimes(1);
  });

  it("signs out only the other sessions", async () => {
    mockAuth.signOut.mockResolvedValue({ error: null });
    expect(await signOutOtherDevices()).toEqual({ ok: true });
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: "others" });
  });
});

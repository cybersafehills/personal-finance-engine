import { codeErrorMessage } from "@/features/auth/registration";

describe("a refused sign-up code", () => {
  it("does not say a wrong code has only expired", () => {
    // The auth server's exact answer for both cases.
    expect(codeErrorMessage({ code: "otp_expired", message: "Token has expired or is invalid" })).toBe("That code is wrong or has expired. Check it, or ask for a new one.");
  });

  it("does not blame the code for other failures", () => {
    expect(codeErrorMessage({ message: "Request rate limit reached" })).toMatch(/Too many attempts/);
    expect(codeErrorMessage({ message: "Network request failed" })).toMatch(/couldn't check/);
  });
});

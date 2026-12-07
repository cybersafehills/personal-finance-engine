import { cleanCode, passwordError, registrationErrorMessage, SIGNUP_CODE_LENGTH, validateRegistration } from "../registration";

describe("sign-up rules", () => {
  it("expects the 8-digit code the server is set to send", () => {
    expect(SIGNUP_CODE_LENGTH).toBe(8);
  });
  it("cleans the email and checks its shape", () => {
    expect(validateRegistration("  Me@Example.COM ", "abcd1234")).toEqual({ email: "me@example.com", emailError: null, passwordError: null });
    expect(validateRegistration("nope", "abcd1234").emailError).toBe("Enter a valid email address.");
  });
  it.each([["short1", /at least 8/], ["abcdefgh", /letter and one number/], ["12345678", /letter and one number/]])("refuses %s", (password, message) => {
    expect(passwordError(password)).toMatch(message);
  });
  it("keeps only the digits of a pasted code, up to its length", () => {
    expect(cleanCode("1234 5678 99")).toBe("12345678");
  });
  it("words server refusals", () => {
    expect(registrationErrorMessage("email rate limit exceeded")).toMatch(/Too many/);
    expect(registrationErrorMessage("boom")).toMatch(/couldn't create/);
  });
});

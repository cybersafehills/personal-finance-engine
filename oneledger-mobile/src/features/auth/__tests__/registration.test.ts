import { cleanCode, isSignupCode, signupCodeBoxes, confirmAfterPasswordChange, confirmPasswordError, mfaDigits, passwordError, registrationErrorMessage, registrationReady, SIGNUP_CODE_LENGTH, validateRegistration } from "../registration";

describe("sign-up rules", () => {
  it("takes a code of 6 to 8 digits, whichever length the server is set to send", () => {
    expect(SIGNUP_CODE_LENGTH).toBe(6);
    expect(["12345", "123456", "1234567", "12345678"].map(isSignupCode)).toEqual([false, true, true, true]);
  });
  it("draws six boxes until a longer code is typed", () => {
    expect(["", "123456", "1234567", "12345678"].map(signupCodeBoxes)).toEqual([6, 6, 7, 8]);
  });
  it("cleans the email and checks its shape", () => {
    expect(validateRegistration("  Me@Example.COM ", "abcd1234")).toEqual({ email: "me@example.com", emailError: null, passwordError: null });
    expect(validateRegistration("nope", "abcd1234").emailError).toBe("Enter a valid email address.");
  });
  it.each([["short1", /at least 8/], ["abcdefgh", /letter and one number/], ["12345678", /letter and one number/]])("refuses %s", (password, message) => {
    expect(passwordError(password)).toMatch(message);
  });
  it("keeps only the digits of a pasted code, up to its length", () => {
    expect(cleanCode("123 456")).toBe("123456");
    expect(cleanCode("1234 5678 99")).toBe("12345678");
  });
  it("words server refusals", () => {
    expect(registrationErrorMessage("email rate limit exceeded")).toMatch(/Too many/);
    expect(registrationErrorMessage("boom")).toMatch(/couldn't create/);
  });
});

describe("confirming the password", () => {
  it("says nothing until both are typed, then only when they differ", () => {
    expect(confirmPasswordError("abcdefg1", "")).toBeNull();
    expect(confirmPasswordError("", "abcdefg1")).toBeNull();
    expect(confirmPasswordError("abcdefg1", "abcdefg1")).toBeNull();
    expect(confirmPasswordError("abcdefg1", "abcdefg2")).toBe("Passwords don't match.");
  });
  it("is ready only with an email and the same password twice", () => {
    expect(registrationReady("me@example.com", "abcdefg1", "abcdefg1")).toBe(true);
    expect(registrationReady("  ", "abcdefg1", "abcdefg1")).toBe(false);
    expect(registrationReady("me@example.com", "abcdefg1", "abcdefg")).toBe(false);
    expect(registrationReady("me@example.com", "", "")).toBe(false);
  });
  it("keeps an authenticator code to six digits", () => {
    expect(mfaDigits("123 456")).toBe("123456");
    expect(mfaDigits("123456123456")).toBe("123456");
    expect(mfaDigits("12a3")).toBe("123");
  });
});

describe("a changed first password", () => {
  it("keeps the confirmation only while it still matches", () => {
    expect(confirmAfterPasswordChange("abcdefg1", "abcdefg1")).toBe("abcdefg1");
    expect(confirmAfterPasswordChange("abcdefg12", "abcdefg1")).toBe("");
    expect(confirmAfterPasswordChange("", "Xy7-generated-Strong")).toBe("");
    expect(confirmAfterPasswordChange("abc", "")).toBe("");
  });
});

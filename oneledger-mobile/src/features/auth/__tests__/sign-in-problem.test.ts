import { SIGN_IN_UNREACHABLE, signInProblem } from "../sign-in-problem";
import { setLocale } from "@/i18n/store";

describe("what a failed sign-in says", () => {
  it("does not say which of email or password was wrong", () => {
    expect(signInProblem({ code: "invalid_credentials", message: "Invalid login credentials" }))
      .toEqual({ kind: "inline", message: "Email or password is incorrect." });
  });

  it("says to confirm the email, and offers the code, when that is all that is missing", () => {
    expect(signInProblem({ code: "invalid_credentials", message: "Email not confirmed" }))
      .toEqual({ kind: "inline", message: "Confirm your email first, with the code we sent you.", needsCode: true });
  });

  it("tells someone held before opening day that nothing is wrong, in their language", () => {
    const refusal = { code: "prelaunch_hold", message: "Any server words" };
    const problem = signInProblem(refusal);
    expect(problem).toMatchObject({ kind: "held", title: "Your account is saved" });
    expect(JSON.stringify(problem)).not.toMatch(/Any server words|wrong|\d/);
    setLocale("fr");
    expect(signInProblem(refusal)).toMatchObject({ kind: "held", title: "Votre compte est enregistré" });
    setLocale("en");
  });

  it.each([["rate_limited", "Try again in a minute."], ["locked_out", "Try again in a few minutes."]])(
    "%s pauses without a countdown",
    (code, message) => {
      expect(signInProblem({ code, message: "x" })).toEqual({ kind: "paused", title: "Too many attempts", message });
    },
  );

  it.each(["fetch failed", "TypeError: fetch failed"])("never shows the server's own \"%s\"", (message) => {
    expect(signInProblem({ code: "invalid_credentials", message }).kind).toBe("unreachable");
  });

  it("doesn't claim the phone is offline when there is no answer", () => {
    const problem = signInProblem({ message: SIGN_IN_UNREACHABLE });
    expect(problem.kind).toBe("unreachable");
    expect(JSON.stringify(problem)).not.toMatch(/offline/i);
  });
});

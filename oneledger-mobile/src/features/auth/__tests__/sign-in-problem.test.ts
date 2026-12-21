import { SIGN_IN_UNREACHABLE, signInProblem } from "../sign-in-problem";

describe("what a failed sign-in says", () => {
  it("does not say which of email or password was wrong", () => {
    expect(signInProblem({ code: "invalid_credentials", message: "Invalid login credentials" }))
      .toEqual({ kind: "inline", message: "Email or password is incorrect." });
  });

  it("keeps other refusals that share that code in their own words", () => {
    expect(signInProblem({ code: "invalid_credentials", message: "Email not confirmed" }))
      .toEqual({ kind: "inline", message: "Email not confirmed" });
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

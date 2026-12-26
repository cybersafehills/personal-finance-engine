import { isPlanLimitOutcome, isPlanRefusal, planLimitOutcome, planLimitText, planRefusalText } from "../limit-message";
import { resetLocaleForTests, setLocale } from "@/i18n/store";

afterEach(() => resetLocaleForTests());

const dbError = { message: "plan_limit_reached:wallets", hint: "limit=1;plan=free", code: "23514" };

describe("plan-limit outcome", () => {
  it("is recognised from the database refusal and carries the allowance", () => {
    const outcome = planLimitOutcome(dbError);
    expect(isPlanLimitOutcome(outcome)).toBe(true);
    expect(outcome).toEqual({ kind: "plan_limit", error: { code: "plan_limit_reached", kind: "wallets", limit: 1, plan: "free" } });
  });

  it("ignores every other error and never mistakes a string outcome for one", () => {
    expect(planLimitOutcome({ message: "permission denied" })).toBeNull();
    expect(planLimitOutcome(null)).toBeNull();
    for (const v of ["saved", "denied", "unconfirmed", null, undefined]) expect(isPlanLimitOutcome(v)).toBe(false);
  });
});

describe("plan-limit wording in the app", () => {
  const error = planLimitOutcome(dbError)!.error;

  it("leaves the way to the plans to the See plans button", () => {
    expect(planLimitText(error)).toBe("Your plan includes up to 1 wallet. Everything you already have stays available.");
  });

  it("says the server's own sentence in French, and leaves any other as it came", () => {
    setLocale("fr", { persist: false });
    expect(planRefusalText("Your plan includes up to 1 wallet. Everything you already have stays available.")).toBe("Votre formule permet jusqu'à 1 portefeuille. Tout ce que vous avez déjà reste disponible.");
    expect(planRefusalText("Something else.")).toBe("Something else.");
  });

  it("knows a finished refusal about the plan from any other failure", () => {
    for (const text of ["Upgrade to schedule reports. Free includes on-demand reports.", "Your plan’s report email recipient limit is reached.", "AI Insights are included with Personal Plus only.", "You don't have enough credits for this statement."]) expect(isPlanRefusal(text)).toBe(true);
    for (const text of ["Could not verify your plan. Try again.", "Enter a valid email address to receive reports.", null, 4]) expect(isPlanRefusal(text)).toBe(false);
  });
});

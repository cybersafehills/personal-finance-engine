import { isPlanLimitOutcome, planLimitOutcome, planLimitText } from "../limit-message";

const mockVisible = jest.fn();
jest.mock("../visibility", () => ({ plansVisible: () => mockVisible() }));

const dbError = { message: "plan_limit_reached:wallets", hint: "limit=2;plan=free", code: "23514" };

describe("plan-limit outcome", () => {
  it("is recognised from the database refusal and carries the allowance", () => {
    const outcome = planLimitOutcome(dbError);
    expect(isPlanLimitOutcome(outcome)).toBe(true);
    expect(outcome).toEqual({ kind: "plan_limit", error: { code: "plan_limit_reached", kind: "wallets", limit: 2, plan: "free" } });
  });

  it("ignores every other error and never mistakes a string outcome for one", () => {
    expect(planLimitOutcome({ message: "permission denied" })).toBeNull();
    expect(planLimitOutcome(null)).toBeNull();
    for (const v of ["saved", "denied", "unconfirmed", null, undefined]) expect(isPlanLimitOutcome(v)).toBe(false);
  });
});

describe("plan-limit wording in the app", () => {
  const error = planLimitOutcome(dbError)!.error;

  it("states the allowance and reassures, with no plans pointer while billing is unavailable", () => {
    mockVisible.mockReturnValue(false);
    const text = planLimitText(error);
    expect(text).toBe("Your plan includes up to 2 wallets. Everything you already have stays available.");
    expect(text).not.toMatch(/plan & billing/i);
  });

  it("adds the plans pointer only once plans are visible", () => {
    mockVisible.mockReturnValue(true);
    expect(planLimitText(error)).toMatch(/Plan & billing/);
  });
});

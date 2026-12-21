import { creditsLeft, planCreditUses, planMonthlyCredits } from "../credit-balance";

it("gives each plan's credits a month", () => {
  expect([planMonthlyCredits("free"), planMonthlyCredits("personal"), planMonthlyCredits("vip"), planMonthlyCredits("business")]).toEqual([50, 250, 1200, 2500]);
});

it("lists only the uses a plan includes", () => {
  expect(planCreditUses("personal")).toEqual(["reports", "statements"]);
  expect(planCreditUses("business")).not.toContain("ai");
});

it("reads the Space's plan credits plus the person's own, and nothing without a balance", () => {
  const credits = { reports: { remaining: 2, limit: 7 }, statements: { remaining: 2, limit: 7 }, ai: { remaining: 0, limit: 0 } } as never;
  expect(creditsLeft({ plan: "personal_plus", enforced: true, refresh_at: "", credits, balance: { plan_total: 250, plan_remaining: 90, bought: 100, remaining: 190 } })).toBe(190);
  expect(creditsLeft({ plan: "personal_plus", enforced: true, refresh_at: "", credits })).toBeNull();
  expect(creditsLeft({ plan: "personal_plus", enforced: false, refresh_at: "", credits })).toBeNull();
});

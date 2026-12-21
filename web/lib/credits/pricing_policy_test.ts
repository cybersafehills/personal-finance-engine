import { assertEquals } from "jsr:@std/assert@1";
import { AI_PLAN_MONTHLY_LIMIT, CREDIT_COSTS, PRICING_POLICY, shownCosts } from "../../shared/pricing-policy.ts";

// Mirrors of the owner's numbers seeded in 20270325000000 (credit_costs, pricing_plan_policy) and 20270402000000 (the Business trial);
// the migration harness pins the same values on the database side.
Deno.test("plan credits a month and in the trial match the owner's numbers", () => {
  assertEquals(
    (["free", "personal", "vip", "business"] as const).map((p) => [PRICING_POLICY[p].planCredits, PRICING_POLICY[p].trialPlanCredits]),
    [[50, null], [250, 60], [1200, 250], [2500, 500]],
  );
});

Deno.test("what each use costs, and the monthly AI limit on plan credits", () => {
  assertEquals(CREDIT_COSTS, {
    reports: 10, statements: 10, statements_detailed: 20, lender_summary: 10,
    ai: 80, packs: 30, extractions: 20, accountant: 50,
  });
  assertEquals(AI_PLAN_MONTHLY_LIMIT, 12);
});

Deno.test("screens show the server's costs when it sends them, else the defaults", () => {
  assertEquals(shownCosts(null), { costs: CREDIT_COSTS, aiLimit: 12 });
  const shown = shownCosts({ costs: { reports: 15, ai: 90 }, ai_plan_limit: 10 });
  assertEquals([shown.costs.reports, shown.costs.ai, shown.costs.packs, shown.aiLimit], [15, 90, 30, 10]);
});

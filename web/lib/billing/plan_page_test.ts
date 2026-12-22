import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { PUBLIC_PLAN_IDS } from "../../shared/pricing-policy.ts";
import { PLAN_SPACE, planNextStep, planTerms, WHERE_PLANS_ARE_SOLD } from "./plan-page.ts";

Deno.test("a subscriber is told how to manage the plan, not that plans can't be bought", () => {
  for (const plan of ["personal_plus", "household", "business"] as const) {
    const text = planNextStep({ plan, granted: null })!;
    assertMatch(text, /Subscriptions/);
    assert(!/can.?not be bought|aren.t available/.test(text), text);
  }
});

Deno.test("someone on Free is told where plans are sold", () => {
  assertEquals(planNextStep({ plan: "free", granted: null }), WHERE_PLANS_ARE_SOLD);
  assertMatch(WHERE_PLANS_ARE_SOLD, /only in the iPhone and iPad app/);
});

Deno.test("free access and a failed read claim nothing about buying", () => {
  assertEquals(planNextStep({ plan: "household", granted: { plan: "household" } }), null);
  assertMatch(planNextStep({ plan: "free", granted: null, lookupFailed: true })!, /couldn’t read/);
});

Deno.test("all four plans are described, and none shows a price", () => {
  for (const id of PUBLIC_PLAN_IDS) assert(!/[$\d]|RWF/.test(planTerms(id) + PLAN_SPACE[id]), id);
  assertMatch(PLAN_SPACE.business, /Organization/);
  assertMatch(PLAN_SPACE.vip, /Personal or Household/);
});

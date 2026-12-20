import { assertEquals } from "jsr:@std/assert@1";
import { featureGate, limitState } from "./plan-gate.ts";

Deno.test("an unlimited allowance is never near or exhausted", () => {
  assertEquals(limitState(500, null), { state: "unlimited", used: 500 });
});

Deno.test("below 80% an allowance is included with what is left", () => {
  assertEquals(limitState(3, 10), { state: "included", used: 3, limit: 10, remaining: 7 });
});

Deno.test("from 80% the user is told before they run out", () => {
  assertEquals(limitState(8, 10), { state: "near", used: 8, limit: 10, remaining: 2 });
  assertEquals(limitState(9, 10), { state: "near", used: 9, limit: 10, remaining: 1 });
});

Deno.test("at the limit it is exhausted, and never reports negative remaining", () => {
  assertEquals(limitState(10, 10), { state: "exhausted", used: 10, limit: 10, remaining: 0 });
  assertEquals(limitState(12, 10), { state: "exhausted", used: 12, limit: 10, remaining: 0 });
});

Deno.test("a zero allowance is exhausted at once, not 'near'", () => {
  assertEquals(limitState(0, 0), { state: "exhausted", used: 0, limit: 0, remaining: 0 });
});

Deno.test("a feature in the plan is included", () => {
  assertEquals(featureGate("cash_flow_forecast", "household"), { state: "included" });
});

Deno.test("a feature outside the plan is locked, pointing to the cheapest plan that has it", () => {
  const gate = featureGate("cash_flow_forecast", "personal_plus");
  assertEquals(gate.state, "locked");
  if (gate.state === "locked") {
    assertEquals(gate.currentPlan, "personal_plus");
    assertEquals(gate.nextPlan, "household");
  }
});

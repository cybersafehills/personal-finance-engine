import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { parsePlanLimitError, parsePlanLimitMessage, planLimitMessage, planLimitMessageFor } from "./plan-limits.ts";

Deno.test("parses the database error with its hint", () => {
  assertEquals(
    parsePlanLimitError({ message: "plan_limit_reached:wallets", hint: "limit=2;plan=free", code: "23514" }),
    { code: "plan_limit_reached", kind: "wallets", limit: 2, plan: "free" },
  );
});

Deno.test("an older error without a hint still parses, with an unknown limit", () => {
  assertEquals(parsePlanLimitError(new Error("plan_limit_reached:goals"))?.limit, null);
});

Deno.test("other errors and malformed kinds are not plan-limit errors", () => {
  assertEquals(parsePlanLimitError({ message: "duplicate key value" }), null);
  assertEquals(parsePlanLimitError({ message: "plan_limit_reached:nonsense" }), null);
  assertEquals(parsePlanLimitError(null), null);
  assertEquals(parsePlanLimitError(undefined), null);
});

Deno.test("message names the allowance and never promises deletion", () => {
  const msg = planLimitMessage({ code: "plan_limit_reached", kind: "wallets", limit: 5, plan: "personal_plus" }, { plansVisible: false });
  assertEquals(msg, "Your plan includes up to 5 wallets. Everything you already have stays available.");
});

Deno.test("singular and per-kind wording", () => {
  assertStringIncludes(planLimitMessage({ code: "plan_limit_reached", kind: "goals", limit: 1, plan: "free" }, { plansVisible: false }), "up to 1 active savings goal.");
  assertStringIncludes(planLimitMessage({ code: "plan_limit_reached", kind: "members", limit: 3, plan: "business" }, { plansVisible: false }), "up to 3 people, including the owner.");
  assertStringIncludes(planLimitMessage({ code: "plan_limit_reached", kind: "budgets", limit: 2, plan: "free" }, { plansVisible: false }), "2 active budgets");
});

Deno.test("the plans pointer appears only where plans are visible", () => {
  const e = { code: "plan_limit_reached", kind: "budgets", limit: 2, plan: "free" } as const;
  assertEquals(planLimitMessage(e, { plansVisible: false }).includes("Plan & billing"), false);
  assertEquals(planLimitMessage(e, { plansVisible: true }).includes("Plan & billing"), true);
});

Deno.test("unknown limit falls back to a generic message", () => {
  assertStringIncludes(planLimitMessage({ code: "plan_limit_reached", kind: "wallets", limit: null, plan: null }, { plansVisible: false }), "reached the limit your plan includes");
});

Deno.test("planLimitMessageFor returns null for unrelated errors", () => {
  assertEquals(planLimitMessageFor({ message: "boom" }, { plansVisible: true }), null);
});

Deno.test("a sentence it wrote is read back, and nothing else is", () => {
  for (const kind of ["wallets", "budgets", "goals", "members", "rules"] as const) {
    for (const limit of [0, 1, 5, null]) {
      for (const plansVisible of [true, false]) {
        const text = planLimitMessage({ code: "plan_limit_reached", kind, limit, plan: "free" }, { plansVisible });
        const read = parsePlanLimitMessage(text);
        assertEquals([read?.kind, read && planLimitMessage(read, { plansVisible })], [kind, text]);
      }
    }
  }
  assertEquals(parsePlanLimitMessage("Your plan includes up to 1 pony."), null);
  assertEquals(parsePlanLimitMessage("Could not save."), null);
});

import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  ENTITLEMENTS,
  type Entitlement,
  isPlan,
  lowestPlanFor,
  PLANS,
  planEntitlements,
  planHasEntitlement,
  planLabel,
} from "./plans.ts";

Deno.test("Free grants basic automation", () => {
  assertEquals(planEntitlements("free"), ["automated_ingestion", "categorization_rules", "extended_history"]);
});

Deno.test("tiers inherit ordinary capabilities; AI and household collaboration are exclusive to Plus", () => {
  const chains: [typeof PLANS[number], typeof PLANS[number]][] = [
    ["free", "personal_plus"],
    ["personal_plus", "household"],
    ["household", "business"],
  ];
  for (const [lower, higher] of chains) {
    for (const e of planEntitlements(lower)) {
      if (higher === "business" && ["ai_financial_commentary", "shared_space"].includes(e)) continue;
      assert(
        planHasEntitlement(higher, e),
        `${higher} should also grant ${e}`,
      );
    }
    assert(
      planEntitlements(higher).length > planEntitlements(lower).length,
      `${higher} adds something over ${lower}`,
    );
  }
});

Deno.test("collaboration entitlements start at Household, not Personal Plus", () => {
  for (const e of ["shared_space", "space_members", "source_sharing"] as const) {
    assert(!planHasEntitlement("personal_plus", e));
    assert(planHasEntitlement("household", e));
  }
});

Deno.test("operational-control entitlements start at Business", () => {
  for (const e of ["approvals", "bills", "reconciliation", "audit_retention"] as const) {
    assert(!planHasEntitlement("household", e));
    assert(planHasEntitlement("business", e));
  }
});

Deno.test("every entitlement is granted by at least one plan", () => {
  for (const e of ENTITLEMENTS) {
    assert(lowestPlanFor(e as Entitlement) !== null, `${e} is unreachable`);
  }
});

Deno.test("lowestPlanFor returns the cheapest tier that unlocks it", () => {
  assertEquals(lowestPlanFor("automated_ingestion"), "free");
  assertEquals(lowestPlanFor("shared_goals"), "household");
  assertEquals(lowestPlanFor("approvals"), "business");
});

Deno.test("no data/export/deletion/security entitlement exists (assessment guardrail)", () => {
  const banned = /export|delete|deletion|backup|download|security|password|mfa|own_data|ledger_access/i;
  for (const e of ENTITLEMENTS) {
    assert(!banned.test(e), `${e} looks like it gates a user's own data/security`);
  }
});

Deno.test("planLabel + isPlan", () => {
  assertEquals(planLabel("personal_plus"), "Personal");
  assert(isPlan("business"));
  assert(!isPlan("enterprise"));
  assert(!isPlan(null));
});

Deno.test("rows the website sells as VIP-only are not in Personal Plus (stored tier of Personal)", () => {
  for (const e of ["cash_flow_forecast", "multi_wallet_insights", "trend_insights", "custom_analysis_periods"] as const) {
    assert(!planHasEntitlement("free", e), `free must not grant ${e}`);
    assert(!planHasEntitlement("personal_plus", e), `personal_plus must not grant ${e}`);
    assert(planHasEntitlement("household", e), `household (VIP) grants ${e}`);
    assert(planHasEntitlement("business", e), `business grants ${e}`);
    assertEquals(lowestPlanFor(e), "household");
  }
});

Deno.test("AI Insights are exclusive to Personal Plus, bill extraction also belongs to Business", () => {
  for (const p of PLANS) {
    assertEquals(planHasEntitlement(p, "ai_financial_commentary"), p === "household");
    assertEquals(planHasEntitlement(p, "document_extraction"), p === "household" || p === "business");
  }
});

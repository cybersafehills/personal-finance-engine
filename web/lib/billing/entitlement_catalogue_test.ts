import { assertEquals } from "jsr:@std/assert@1";
import { CATEGORIES } from "../../../marketing/src/data/plans.ts";
import { COMMERCIAL_TIER, TIER_BY_COMMERCIAL_PLAN } from "../../shared/billing/tiers.ts";
import { planHasEntitlement, type Entitlement } from "../../shared/plans.ts";

// Does what each stored tier actually unlocks match the commercial feature catalogue?
// A catalogue row is "mapped" when an entitlement implements it. Everything else is a
// promise with no gate behind it. Both lists are locked here so a change is deliberate.
const MAPPED: Record<string, Entitlement> = {
  "Cash-flow forecasting": "cash_flow_forecast",
  "Multi-wallet intelligence": "multi_wallet_insights",
  "Trend analysis and unusual-transaction insights": "trend_insights",
  "Custom analysis periods": "custom_analysis_periods",
  "Business cash-flow analysis and summaries": "business_cash_flow",
  "Shared Space with a partner or family": "shared_space",
  "Role-based access": "finance_roles",
  "AI Insights": "ai_financial_commentary",
};
const rows = CATEGORIES.flatMap((c) => c.rows);
const offered = (v: string | boolean) => v !== false;

Deno.test("tier mapping matches the database mapping", () => {
  assertEquals(TIER_BY_COMMERCIAL_PLAN, { personal: "personal_plus", vip: "household", business: "business" });
  assertEquals(COMMERCIAL_TIER.household, "vip");
});

Deno.test("mapped catalogue rows agree with the entitlements", () => {
  const disagreements: string[] = [];
  for (const [name, ent] of Object.entries(MAPPED)) {
    const row = rows.find((r) => r.name === name)!;
    for (const plan of ["personal", "vip", "business"] as const) {
      if (offered(row[plan]) !== planHasEntitlement(TIER_BY_COMMERCIAL_PLAN[plan], ent)) disagreements.push(`${name}@${plan}`);
    }
  }
  // The forecasting discrepancy (personal_plus used to include cash_flow_forecast) was fixed in Phase 3.
  assertEquals(disagreements, []);
});

Deno.test("catalogue rows that no entitlement gates are listed, so they are not mistaken for enforced features", () => {
  const gated = new Set(Object.keys(MAPPED));
  const exclusive = rows.filter((r) => !gated.has(r.name) && [r.personal, r.vip, r.business].some((v) => v === false));
  assertEquals(exclusive.map((r) => r.name).sort(), ["Accountant packages", "Bill and invoice review and matching", "Business approvals and reconciliation", "Financial packs"].sort());
});

Deno.test("bill reading is off for iOS 1.0, so the pricing table does not sell it", () => {
  assertEquals(rows.some((r) => /extraction/i.test(r.name)), false);
});

Deno.test("features put off to a later version are not sold", () => {
  for (const later of ["Advanced financial automation", "Customer and merchant intelligence", "Dedicated business workspace", "Business wallets and categorisation"]) {
    assertEquals(rows.some((r) => r.name === later), false, later);
  }
});

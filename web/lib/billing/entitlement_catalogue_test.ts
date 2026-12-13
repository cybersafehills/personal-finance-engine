import { assertEquals } from "jsr:@std/assert@1";
import { CATEGORIES } from "../../../marketing/src/data/plans.ts";
import { COMMERCIAL_TIER, TIER_BY_COMMERCIAL_PLAN } from "../../shared/billing/tiers.ts";
import { planHasEntitlement, type Entitlement } from "../../shared/plans.ts";

// Does what each stored tier actually unlocks match the commercial feature catalogue?
// A catalogue row is "mapped" when an entitlement implements it. Everything else is a
// promise with no gate behind it. Both lists are locked here so a change is deliberate.
const MAPPED: Record<string, Entitlement> = {
  "Cash-flow forecasting": "cash_flow_forecast",
  "Shared Space with a partner or family": "shared_space",
  "Role-based access": "finance_roles",
  "Dedicated business workspace": "multi_account_workspace",
};
const rows = CATEGORIES.flatMap((c) => c.rows);
const offered = (v: string | boolean) => v !== false;

Deno.test("tier mapping matches the database mapping", () => {
  assertEquals(TIER_BY_COMMERCIAL_PLAN, { personal: "personal_plus", vip: "household", business: "business" });
  assertEquals(COMMERCIAL_TIER.household, "vip");
});

Deno.test("mapped catalogue rows agree with the entitlements, except the one known discrepancy", () => {
  const disagreements: string[] = [];
  for (const [name, ent] of Object.entries(MAPPED)) {
    const row = rows.find((r) => r.name === name)!;
    for (const plan of ["personal", "vip", "business"] as const) {
      if (offered(row[plan]) !== planHasEntitlement(TIER_BY_COMMERCIAL_PLAN[plan], ent)) disagreements.push(`${name}@${plan}`);
    }
  }
  // Catalogue: forecasting is VIP and Business only. Entitlements: personal_plus includes cash_flow_forecast.
  // Owner decision needed: fix the catalogue or the entitlement before enforcement is enabled.
  assertEquals(disagreements, ["Cash-flow forecasting@personal"]);
});

Deno.test("catalogue rows that no entitlement gates are listed, so they are not mistaken for enforced features", () => {
  const gated = new Set(Object.keys(MAPPED));
  const exclusive = rows.filter((r) => !gated.has(r.name) && [r.personal, r.vip, r.business].some((v) => v === false));
  assertEquals(exclusive.map((r) => r.name), [
    "Multi-wallet intelligence", "Trend analysis and unusual-transaction insights", "Custom analysis periods",
    "Advanced financial automation", "Business wallets and categorisation", "Business cash-flow analysis and summaries",
    "Customer and merchant intelligence", "Authorised users",
  ]);
});

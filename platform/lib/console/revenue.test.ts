import assert from "node:assert/strict";
import test from "node:test";
import type { Product } from "./pricing.ts";
import { listValuePerMonth, readinessChecks, type Operations } from "./revenue.ts";

const v = (amount_rwf: number) => [{ version: 1, amount_rwf, effective_from: "2026-12-08", recorded_at: "2026-12-08", note: null, state: "current" as const }];
const products: Product[] = [
  { id: "personal_monthly", plan_code: "personal", billing_interval: "monthly", versions: v(4000) },
  { id: "personal_yearly", plan_code: "personal", billing_interval: "yearly", versions: v(48000) },
];
const dark: Operations = { controls: [{ provider: "apple", enabled: false, reconcile_entitlements: false }], states: [], events: [] };

test("a dark platform is not ready and reports why", () => {
  const c = readinessChecks(dark, products);
  assert.equal(c.find((x) => x.key === "catalogue")?.done, true);
  assert.deepEqual(c.filter((x) => !x.done).map((x) => x.key), ["provider", "entitlements", "events", "subscriptions"]);
});

test("null controls (empty aggregate) do not throw", () => {
  assert.equal(readinessChecks({ ...dark, controls: null }, products).length, 5);
});

test("no active subscriptions means no value, never zero", () => {
  assert.equal(listValuePerMonth(dark, products), null);
  assert.equal(listValuePerMonth({ ...dark, states: [{ provider: "apple", status: "expired", product_id: "personal_monthly", subscriptions: 3 }] }, products), null);
});

test("yearly price is spread over twelve months, only active states count", () => {
  const ops: Operations = { ...dark, states: [
    { provider: "apple", status: "active", product_id: "personal_monthly", subscriptions: 2 },
    { provider: "google", status: "trialing", product_id: "personal_yearly", subscriptions: 1 },
    { provider: "google", status: "cancelled", product_id: "personal_monthly", subscriptions: 9 },
  ] };
  assert.deepEqual(listValuePerMonth(ops, products), { monthlyCents: 281, active: 3 });
});

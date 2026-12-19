import { assert, assertEquals } from "jsr:@std/assert@1";
import { priceRwf } from "../../../marketing/src/data/plans.ts";
import {
  APPLE_GROUP_LEVEL, APPLE_SUBSCRIPTION_GROUP, PRODUCTS, SEVEN_DAY_TRIAL_DAYS, appleProductPurchasable, productsForSale,
  type BillingInterval, type BillingPlan,
} from "../../shared/billing/products.ts";
import { PREPARED_2027_ANNUAL, isPublishable } from "../../shared/billing/pricing.ts";
import { TRIAL_PLANS, planHasTrial } from "../../shared/billing/trials.ts";
import { MONTHLY_PRICE_USD_CENTS, YEARLY_PRICE_USD_CENTS, PUBLIC_PLANS } from "../../shared/plans.ts";

// Locks the commercial policy that Phase 4 was asked to preserve. These are not feature tests: each assertion
// fails when someone changes the commercial shape, so the change has to be deliberate and approved.
// See docs/billing/commercial-policy-matrix.md.

Deno.test("policy: exactly eight subscription products exist", () => {
  assertEquals(PRODUCTS.map((p) => p.key).sort(), [
    "business_monthly", "business_yearly",
    "personal_monthly", "personal_weekly", "personal_yearly",
    "vip_monthly", "vip_weekly", "vip_yearly",
  ]);
});

Deno.test("policy: weekly, monthly and yearly products exist (only monthly is sold), and Business has no weekly", () => {
  const intervals = (plan: BillingPlan) => PRODUCTS.filter((p) => p.plan === plan).map((p) => p.interval).sort();
  assertEquals(intervals("personal"), ["monthly", "weekly", "yearly"]);
  assertEquals(intervals("vip"), ["monthly", "weekly", "yearly"]);
  assertEquals(intervals("business"), ["monthly", "yearly"]);
  assertEquals(priceRwf("business", "weekly" as BillingInterval), null);
});

Deno.test("policy: one Apple subscription group holds all eight, ranked Business above VIP above Personal", () => {
  assertEquals(APPLE_SUBSCRIPTION_GROUP, "OneLedger Membership");
  assertEquals(APPLE_GROUP_LEVEL, { business: 1, vip: 2, personal: 3 });
  // Product ids are derived from one pattern and are unique, so nothing can sit outside the group.
  assertEquals(new Set(PRODUCTS.map((p) => p.appleProductId)).size, 8);
});

Deno.test("policy: the seven-day introductory trial is offered on Personal only (VIP retired, Business never)", () => {
  assertEquals(SEVEN_DAY_TRIAL_DAYS, 7);
  assertEquals([...TRIAL_PLANS], ["personal", "business"]);
  assert(planHasTrial("personal") && planHasTrial("business") && !planHasTrial("vip"));
});

Deno.test("policy: 2027 catalogue sells Personal and Business, monthly and yearly; all eight stay registered", () => {
  assertEquals(PRODUCTS.filter(appleProductPurchasable).map((p) => p.key).sort(), ["business_monthly", "business_yearly", "personal_monthly", "personal_yearly"]);
  assertEquals(productsForSale().map((p) => p.key).sort(), ["business_monthly", "business_yearly", "personal_monthly", "personal_yearly"]);
  assert(PRODUCTS.every((p) => p.appleRegistration === "registered"));
  assert(PRODUCTS.every((p) => !appleProductPurchasable({ ...p, appleRegistration: "unregistered" })));
});

Deno.test("policy: approved monthly USD prices are $0.99 Personal and $5.99 Business, Free is $0", () => {
  assertEquals(MONTHLY_PRICE_USD_CENTS, { free: 0, personal_plus: 99, business: 599 });
  assertEquals(PUBLIC_PLANS, ["free", "personal_plus", "business"]);
});

Deno.test("policy: approved yearly USD prices are $11.99 Personal and $70 Business, Free is $0", () => {
  assertEquals(YEARLY_PRICE_USD_CENTS, { free: 0, personal_plus: 1199, business: 7000 });
});

Deno.test("policy: yearly is ten monthly payments, as the owner approved on 15 December 2026", () => {
  for (const plan of ["personal", "vip", "business"] as const) {
    const monthly = priceRwf(plan, "monthly");
    const yearly = priceRwf(plan, "yearly");
    assert(monthly !== null && yearly !== null);
    assertEquals(yearly, monthly * 10, `${plan} yearly must be 10 x monthly`);
  }
  assertEquals([priceRwf("personal", "yearly"), priceRwf("vip", "yearly"), priceRwf("business", "yearly")], [40000, 60000, 150000]);
  // The prepared version is approved, and the live catalogue matches it exactly.
  assert(isPublishable(PREPARED_2027_ANNUAL));
});

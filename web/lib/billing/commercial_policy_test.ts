import { assert, assertEquals } from "jsr:@std/assert@1";
import { priceRwf } from "../../../marketing/src/data/plans.ts";
import {
  APPLE_GROUP_LEVEL, APPLE_SUBSCRIPTION_GROUP, PRODUCTS, SEVEN_DAY_TRIAL_DAYS, appleProductPurchasable,
  type BillingInterval, type BillingPlan,
} from "../../shared/billing/products.ts";
import { PREPARED_2027_ANNUAL, isPublishable } from "../../shared/billing/pricing.ts";
import { TRIAL_PLANS, planHasTrial } from "../../shared/billing/trials.ts";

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

Deno.test("policy: weekly, monthly and yearly are all sold, and Business has no weekly", () => {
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

Deno.test("policy: the seven-day introductory trial is for Personal and VIP only, and is one trial per group", () => {
  assertEquals(SEVEN_DAY_TRIAL_DAYS, 7);
  assertEquals([...TRIAL_PLANS].sort(), ["personal", "vip"]);
  assert(planHasTrial("personal") && planHasTrial("vip") && !planHasTrial("business"));
});

Deno.test("policy: nothing is purchasable until the owner registers it in App Store Connect", () => {
  assert(PRODUCTS.every((p) => !appleProductPurchasable(p)));
});

Deno.test("policy: the live yearly prices are still twelve monthly payments; the proposed annual prices are not published", () => {
  for (const plan of ["personal", "vip", "business"] as const) {
    const monthly = priceRwf(plan, "monthly");
    const yearly = priceRwf(plan, "yearly");
    assert(monthly !== null && yearly !== null);
    // Changing this is a three-part owner decision (see docs/billing/annual-pricing-activation.md).
    assertEquals(yearly, monthly * 12, `${plan} yearly must stay 12 x monthly until annual pricing is approved`);
  }
  // The proposed annual list stays prepared, never published, until the owner approves it.
  assertEquals(PREPARED_2027_ANNUAL.approval, null);
  assertEquals(isPublishable(PREPARED_2027_ANNUAL), false);
});

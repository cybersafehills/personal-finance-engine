import assert from "node:assert/strict";
import test from "node:test";
import { formatRwf, needsRefundReview, reasonLabel, trialShare, type BillingOverview } from "./billing.ts";

const overview: BillingOverview = {
  by_status: [{ provider: "apple", status: "trialing", subscriptions: 1 }, { provider: "apple", status: "active", subscriptions: 2 }, { provider: "apple", status: "expired", subscriptions: 9 }],
  trials_active: 1, expiring_7d: 0, by_product: [], estimated_monthly_recurring_rwf: 12000, revenue_basis: "list price",
};

test("trial share counts only live subscriptions", () => assert.equal(trialShare(overview), 1 / 3));
test("trial share of nothing is zero", () => assert.equal(trialShare({ ...overview, by_status: [] }), 0));
test("reasons are readable, unknown codes pass through", () => {
  assert.match(reasonLabel("duplicate_subscription_for_space"), /double payment/);
  assert.equal(reasonLabel("something_new"), "something_new");
});
test("only a duplicate subscription is flagged for refund review", () => {
  assert.equal(needsRefundReview("duplicate_subscription_for_space"), true);
  assert.equal(needsRefundReview("no_account_token"), false);
});
test("rwf formatting", () => assert.equal(formatRwf(1500000), "RWF 1,500,000"));

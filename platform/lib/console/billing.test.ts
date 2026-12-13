import assert from "node:assert/strict";
import test from "node:test";
import { ESCALATION_LABEL, formatRwf, needsRefundReview, reasonLabel, sandboxRisk, trialShare, type BillingOverview, type SandboxSpaces } from "./billing.ts";

const overview: BillingOverview = {
  by_status: [{ provider: "apple", status: "trialing", subscriptions: 1 }, { provider: "apple", status: "active", subscriptions: 2 }, { provider: "apple", status: "expired", subscriptions: 9 }],
  trials_active: 1, expiring_7d: 0, sandbox_subscriptions: 0, by_product: [], estimated_monthly_recurring_rwf: 12000, revenue_basis: "list price",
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

const space = (over: Partial<SandboxSpaces["spaces"][number]> = {}) => ({ space_ref: "...ab12", note: "app review demo", added_at: "2026-12-13T00:00:00Z", holds_production_subscription: false, sandbox_subscriptions: 0, ...over });
const sandbox = (over: Partial<SandboxSpaces> = {}): SandboxSpaces => ({ sandbox_enabled: false, spaces: [], recent_changes: [], access: "read only", ...over });

test("the sandbox boundary is closed unless the switch is on and a Space is allowlisted", () => {
  assert.equal(sandboxRisk(sandbox()), "closed");
  assert.equal(sandboxRisk(sandbox({ sandbox_enabled: true })), "closed");
  assert.equal(sandboxRisk(sandbox({ spaces: [space()] })), "closed");
  assert.equal(sandboxRisk(sandbox({ sandbox_enabled: true, spaces: [space()] })), "open");
});
test("a production Space on the sandbox allowlist is always reported as a defect", () => {
  assert.equal(sandboxRisk(sandbox({ spaces: [space({ holds_production_subscription: true })] })), "defect");
});
test("escalation states have plain labels", () => {
  assert.match(ESCALATION_LABEL.flagged, /30/);
  assert.match(ESCALATION_LABEL.review_required, /90/);
});

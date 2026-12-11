import assert from "node:assert/strict";
import test from "node:test";
import { buildFeatures, limitMatrix, type Controls } from "./controls.ts";

const base: Controls = {
  generated_at: "2026-12-11T00:00:00Z",
  notification_controls: [
    { key: "engagement", enabled: false, limit: null, note: "Master", updated_at: "x" },
    { key: "engagement_weekly_cap", enabled: true, limit: 3, note: null, updated_at: "x" },
    { key: "some.new_key", enabled: false, limit: null, note: null, updated_at: "x" },
  ],
  partner_delivery: false, plan_enforcement: false,
  provider_controls: [{ provider: "apple", enabled: false, reconcile_entitlements: false }],
  referral_campaigns: { total: 0, enabled: 0 }, growth_presentations: {},
  plan_limit_rules: [{ plan: "personal_plus", kind: "wallets", max_count: 5 }],
  plan_assignments: [{ plan: "free", workspaces: 27 }],
};

test("features: known keys are labelled, unknown keys are tidied not dropped", () => {
  const f = buildFeatures(base);
  assert.equal(f.find((x) => x.key === "notification:engagement")?.label, "Optional notifications (master switch)");
  assert.equal(f.find((x) => x.key === "notification:some.new_key")?.label, "Some new key");
  assert.match(f.find((x) => x.key === "notification:engagement_weekly_cap")!.detail, /limit 3/);
});

test("features: release-managed switches are never offered a console toggle", () => {
  const f = buildFeatures(base);
  assert.equal(f.find((x) => x.key === "plan_enforcement")?.managedBy, "release");
  assert.equal(f.find((x) => x.key === "provider:apple")?.managedBy, "release");
});

test("features: null singleton rows are omitted, not shown as off", () => {
  assert.equal(buildFeatures({ ...base, partner_delivery: null }).some((x) => x.key === "partners"), false);
});

test("limit matrix: a missing rule is null (undecided), never unlimited or zero", () => {
  const m = limitMatrix(base);
  assert.deepEqual(m.map((r) => r.plan), ["free", "personal_plus"]);
  assert.equal(m[0].wallets, null);
  assert.equal(m[0].workspaces, 27);
  assert.equal(m[1].wallets, 5);
  assert.equal(m[1].budgets, null);
});

test("support channel switches appear as console-managed rows", () => {
  const f = buildFeatures({ ...base, support_channels: [{ key: "whatsapp_inbound", enabled: false }] });
  const row = f.find((x) => x.key === "support:whatsapp_inbound");
  assert.equal(row?.area, "Support");
  assert.equal(row?.on, false);
  assert.equal(row?.managedBy, "console");
});

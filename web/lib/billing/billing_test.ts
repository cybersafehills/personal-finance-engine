import { assert, assertEquals } from "jsr:@std/assert@1";
import { normalizeAppleNotification } from "../../shared/billing/apple.ts";
import { resolveWorkspaceEntitlement, PLAN_TIER_MAP } from "../../shared/billing/entitlement.ts";
import { accessUntil, hasAccess, reduce, type BillingEvent, type SubState } from "../../shared/billing/lifecycle.ts";
import { PREPARED_2027_ANNUAL, isPublishable } from "../../shared/billing/pricing.ts";
import { APPLE_GROUP_LEVEL, PRODUCTS, appleProductPurchasable, productByAppleId } from "../../shared/billing/products.ts";
import { auditAppleTrial, decideOwnedTrial, showTrialOffer, type TrialRecord } from "../../shared/billing/trials.ts";

const T = (d: string) => `2027-01-${d}T00:00:00.000Z`;
const ev = (o: Partial<BillingEvent>): BillingEvent => ({
  provider: "apple", eventId: "e1", kind: "purchase", originalTransactionId: "o1", transactionId: "t1",
  productKey: "personal_monthly", occurredAt: T("01"), periodStart: T("01"), periodEnd: T("31"),
  graceEnd: null, isTrial: false, autoRenew: true, environment: "production", workspaceId: "w1", userId: "u1", ...o,
});

Deno.test("registry: eight products, approved ids, none registered, no Business weekly", () => {
  assertEquals(PRODUCTS.map((p) => p.appleProductId).sort(), [
    "me.oneledger.business.monthly", "me.oneledger.business.yearly",
    "me.oneledger.personal.monthly", "me.oneledger.personal.weekly", "me.oneledger.personal.yearly",
    "me.oneledger.vip.monthly", "me.oneledger.vip.weekly", "me.oneledger.vip.yearly",
  ]);
  assert(PRODUCTS.every((p) => p.appleRegistration === "unregistered" && !appleProductPurchasable(p)));
  assertEquals(productByAppleId("me.oneledger.business.weekly"), undefined);
  assertEquals([APPLE_GROUP_LEVEL.business, APPLE_GROUP_LEVEL.vip, APPLE_GROUP_LEVEL.personal], [1, 2, 3]);
});

Deno.test("pricing: prepared version is unapproved, annual is ten months, weekly/monthly unchanged", () => {
  const p = PREPARED_2027_ANNUAL.pricesRwf;
  assertEquals(isPublishable(PREPARED_2027_ANNUAL), false);
  for (const plan of ["personal", "vip", "business"] as const) {
    assertEquals(p[`${plan}_yearly`], 10 * p[`${plan}_monthly`]);
  }
  assertEquals([p.personal_weekly, p.personal_monthly, p.vip_weekly, p.vip_monthly, p.business_monthly], [1000, 4000, 1500, 6000, 15000]);
  assertEquals(Object.keys(p).length, 8);
});

Deno.test("lifecycle: purchase, renewal, failure with grace, recovery, expiry for every product", () => {
  for (const p of PRODUCTS) {
    const now = new Date(T("10"));
    let s = reduce(null, ev({ productKey: p.key })).state;
    assertEquals([s.status, hasAccess(s, now)], ["active", true]);
    s = reduce(s, ev({ eventId: "e2", kind: "renewal_failed", occurredAt: T("31"), graceEnd: "2027-02-05T00:00:00.000Z", productKey: p.key })).state;
    assertEquals(s.status, "in_grace");
    assertEquals(hasAccess(s, new Date("2027-02-01T00:00:00Z")), true);
    assertEquals(hasAccess(s, new Date("2027-02-06T00:00:00Z")), false);
    s = reduce(s, ev({ eventId: "e3", kind: "renewal", occurredAt: "2027-02-02T00:00:00.000Z", periodStart: "2027-02-01T00:00:00.000Z", periodEnd: "2027-03-01T00:00:00.000Z", productKey: p.key })).state;
    assertEquals([s.status, s.graceEnd], ["active", null]);
    s = reduce(s, ev({ eventId: "e4", kind: "expired", occurredAt: "2027-03-02T00:00:00.000Z", productKey: p.key })).state;
    assertEquals([s.status, s.autoRenew], ["expired", false]);
  }
});

Deno.test("lifecycle: failure without grace is billing retry and grants no access", () => {
  let s = reduce(null, ev({})).state;
  s = reduce(s, ev({ eventId: "e2", kind: "renewal_failed", occurredAt: T("31") })).state;
  assertEquals([s.status, hasAccess(s, new Date("2027-02-01T00:00:00Z"))], ["in_billing_retry", false]);
});

Deno.test("lifecycle: trial, auto-renew off keeps access until period end, refund revokes", () => {
  let s = reduce(null, ev({ isTrial: true, periodEnd: T("08") })).state;
  assertEquals(s.status, "trialing");
  s = reduce(s, ev({ eventId: "e2", kind: "auto_renew_changed", autoRenew: false, occurredAt: T("02") })).state;
  assertEquals([s.autoRenew, hasAccess(s, new Date(T("05")))], [false, true]);
  s = reduce(s, ev({ eventId: "e3", kind: "refund", occurredAt: T("03") })).state;
  assertEquals([s.status, accessUntil(s, new Date(T("04")))], ["revoked", null]);
});

Deno.test("lifecycle: stale events are ignored, but a late refund still applies", () => {
  let s = reduce(null, ev({ occurredAt: T("20") })).state;
  const stale = reduce(s, ev({ eventId: "old", kind: "expired", occurredAt: T("10") }));
  assertEquals([stale.changed, stale.note, stale.state.status], [false, "stale", "active"]);
  s = reduce(s, ev({ eventId: "late", kind: "refund", occurredAt: T("10") })).state;
  assertEquals(s.status, "revoked");
});

Deno.test("lifecycle: replaying the same state change is a no-op and never double-increments version", () => {
  const a = reduce(null, ev({}));
  const b = reduce(a.state, ev({}));
  assertEquals([a.state.version, b.changed, b.state.version], [1, false, 1]);
});

Deno.test("lifecycle: downgrade waits for renewal, upgrade is immediate", () => {
  let s = reduce(null, ev({ productKey: "vip_monthly" })).state;
  s = reduce(s, ev({ eventId: "d", kind: "renewal_pref_changed", productKey: "personal_monthly", occurredAt: T("02") })).state;
  assertEquals([s.productKey, s.pendingProductKey], ["vip_monthly", "personal_monthly"]);
  s = reduce(s, ev({ eventId: "r", kind: "renewal", productKey: "personal_monthly", occurredAt: T("31") })).state;
  assertEquals([s.productKey, s.pendingProductKey], ["personal_monthly", null]);
  s = reduce(s, ev({ eventId: "u", kind: "product_changed", productKey: "business_yearly", occurredAt: "2027-02-01T00:00:00.000Z", periodEnd: "2028-02-01T00:00:00.000Z" })).state;
  assertEquals(s.productKey, "business_yearly");
});

Deno.test("lifecycle: linking never moves a subscription to another workspace", () => {
  let s = reduce(null, ev({ workspaceId: null, userId: null })).state;
  s = reduce(s, ev({ eventId: "l", kind: "link", workspaceId: "w1", userId: "u1", occurredAt: T("02") })).state;
  assertEquals(s.workspaceId, "w1");
  s = reduce(s, ev({ eventId: "l2", kind: "link", workspaceId: "w2", userId: "u2", occurredAt: T("03") })).state;
  assertEquals([s.workspaceId, s.userId], ["w1", "u1"]);
});

const sub = (o: Partial<SubState>): SubState => ({ ...reduce(null, ev({})).state, ...o });

Deno.test("entitlement: highest plan wins, duplicates are flagged, expired grants nothing", () => {
  const now = new Date(T("10"));
  const r = resolveWorkspaceEntitlement([
    sub({ originalTransactionId: "a", productKey: "personal_yearly", periodEnd: "2028-01-01T00:00:00.000Z" }),
    sub({ originalTransactionId: "b", provider: "irembopay", productKey: "vip_monthly" }),
    sub({ originalTransactionId: "c", productKey: "business_monthly", status: "expired" }),
  ], now);
  assertEquals([r.plan, r.provider, r.duplicates.length], ["vip", "irembopay", 1]);
  assertEquals(resolveWorkspaceEntitlement([sub({ status: "expired" })], now).plan, null);
});

Deno.test("entitlement: the plan->tier mapping is undecided, so nothing can be enforced", () => {
  assert(Object.values(PLAN_TIER_MAP).every((t) => t === null));
});

const rec = (o: Partial<TrialRecord>): TrialRecord => ({ provider: "apple", userId: "u1", workspaceId: "w1", originalTransactionId: "o1", productKey: "personal_weekly", startedAt: T("01"), ...o });

Deno.test("trials: switching plan, interval or provider never earns another owned trial", () => {
  const h = [rec({})];
  assertEquals(decideOwnedTrial(h, { userId: "u1", workspaceId: "w9" }), { eligible: false, reason: "user_already_trialed" });
  assertEquals(decideOwnedTrial(h, { userId: "u2", workspaceId: "w1" }), { eligible: false, reason: "workspace_already_trialed" });
  assertEquals(decideOwnedTrial(h, { userId: "u2", workspaceId: "w2" }), { eligible: true });
  assertEquals(decideOwnedTrial([], { userId: "u1", workspaceId: null }), { eligible: true });
});

Deno.test("trials: Apple eligibility is authoritative; history never hides or grants an Apple offer", () => {
  assertEquals(showTrialOffer({ provider: "apple", storeKitEligible: true }), true);
  assertEquals(showTrialOffer({ provider: "apple", storeKitEligible: false }), false);
  assertEquals(showTrialOffer({ provider: "apple", storeKitEligible: null }), false);
  // An Apple trial that conflicts with OneLedger history is recorded and flagged, not rejected.
  assertEquals(auditAppleTrial([rec({ provider: "irembopay", originalTransactionId: null })], { userId: "u1", workspaceId: "w1", originalTransactionId: "o2" }),
    { record: true, conflict: "user_already_trialed" });
  // The same Apple subscription re-notified is not a conflict with itself.
  assertEquals(auditAppleTrial([rec({})], { userId: "u1", workspaceId: "w1", originalTransactionId: "o1" }).conflict, null);
});

const note = (type: string, subtype?: string) => ({ notificationType: type, subtype, notificationUUID: "uuid-1", signedDate: 1800000000000, data: { environment: "Production" } });
const tx = (o = {}) => ({ transactionId: "t1", originalTransactionId: "o1", productId: "me.oneledger.vip.yearly", purchaseDate: 1799000000000, expiresDate: 1830000000000, ...o });

Deno.test("apple: notification types map to lifecycle kinds, for all eight product ids", () => {
  const cases: [string, string | undefined, string][] = [
    ["SUBSCRIBED", "INITIAL_BUY", "purchase"], ["DID_RENEW", undefined, "renewal"], ["DID_FAIL_TO_RENEW", "GRACE_PERIOD", "renewal_failed"],
    ["GRACE_PERIOD_EXPIRED", undefined, "grace_expired"], ["EXPIRED", "VOLUNTARY", "expired"], ["REFUND", undefined, "refund"],
    ["REVOKE", undefined, "revoke"], ["DID_CHANGE_RENEWAL_PREF", "UPGRADE", "product_changed"], ["REFUND_REVERSED", undefined, "renewal"],
  ];
  for (const [t, st, kind] of cases) {
    const r = normalizeAppleNotification(note(t, st), tx(), { autoRenewStatus: 1 });
    assert(r.ok && r.event.kind === kind, `${t} -> ${kind}`);
  }
  for (const p of PRODUCTS) {
    const r = normalizeAppleNotification(note("DID_RENEW"), tx({ productId: p.appleProductId }), null);
    assert(r.ok && r.event.productKey === p.key);
  }
});

Deno.test("apple: free trial flag, grace date, auto-renew subtype, sandbox, and rejects", () => {
  const trial = normalizeAppleNotification(note("SUBSCRIBED"), tx({ offerType: 1, offerDiscountType: "FREE_TRIAL" }), null);
  assert(trial.ok && trial.event.isTrial);
  const paidIntro = normalizeAppleNotification(note("SUBSCRIBED"), tx({ offerType: 1, offerDiscountType: "PAY_AS_YOU_GO" }), null);
  assert(paidIntro.ok && !paidIntro.event.isTrial);
  const g = normalizeAppleNotification(note("DID_FAIL_TO_RENEW", "GRACE_PERIOD"), tx(), { gracePeriodExpiresDate: 1800500000000 });
  assert(g.ok && g.event.graceEnd === new Date(1800500000000).toISOString());
  const off = normalizeAppleNotification(note("DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_DISABLED"), tx(), null);
  assert(off.ok && off.event.autoRenew === false);
  const sb = normalizeAppleNotification({ ...note("DID_RENEW"), data: { environment: "Sandbox" } }, tx(), null);
  assert(sb.ok && sb.event.environment === "sandbox");
  assertEquals(normalizeAppleNotification(note("TEST"), null, null), { ok: false, reason: "ignored_type" });
  assertEquals(normalizeAppleNotification(note("DID_RENEW"), tx({ productId: "other.app.product" }), null), { ok: false, reason: "unknown_product" });
  assertEquals(normalizeAppleNotification(note("DID_RENEW"), null, null), { ok: false, reason: "missing_transaction" });
  assertEquals(normalizeAppleNotification(note("DID_RENEW"), tx({ expiresDate: undefined }), null), { ok: false, reason: "missing_dates" });
  const pref = normalizeAppleNotification(note("DID_CHANGE_RENEWAL_PREF", "DOWNGRADE"), tx(), { autoRenewProductId: "me.oneledger.personal.weekly" });
  assert(pref.ok && pref.event.kind === "renewal_pref_changed" && pref.event.productKey === "personal_weekly");
});

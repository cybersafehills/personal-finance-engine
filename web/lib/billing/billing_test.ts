import { assert, assertEquals } from "jsr:@std/assert@1";
import { normalizeAppleNotification } from "../../shared/billing/apple.ts";
import { toVerifiedEvent, type BillingEvent } from "../../shared/billing/lifecycle.ts";
import { reconcile } from "../../shared/billing/reconcile.ts";
import { PREPARED_2027_ANNUAL, isPublishable } from "../../shared/billing/pricing.ts";
import { APPLE_GROUP_LEVEL, PRODUCTS, appleProductPurchasable, productByAppleId } from "../../shared/billing/products.ts";
import { auditAppleTrial, decideOwnedTrial, planHasTrial, showTrialOffer, type TrialRecord } from "../../shared/billing/trials.ts";

const T = (d: string) => `2027-01-${d}T00:00:00.000Z`;
const ev = (o: Partial<BillingEvent>): BillingEvent => ({
  provider: "apple", eventId: "e1", kind: "purchase", originalTransactionId: "o1", transactionId: "t1",
  productKey: "personal_monthly", occurredAt: T("01"), periodStart: T("01"), periodEnd: T("31"),
  graceEnd: null, isTrial: false, autoRenew: true, environment: "production", ...o,
});

Deno.test("registry: eight products, approved ids, all registered, no Business weekly", () => {
  assertEquals(PRODUCTS.map((p) => p.appleProductId).sort(), [
    "me.oneledger.business.monthly", "me.oneledger.business.yearly",
    "me.oneledger.personal.monthly", "me.oneledger.personal.weekly", "me.oneledger.personal.yearly",
    "me.oneledger.vip.monthly", "me.oneledger.vip.weekly", "me.oneledger.vip.yearly",
  ]);
  assert(PRODUCTS.every((p) => p.appleRegistration === "registered" && appleProductPurchasable(p)));
  assertEquals(productByAppleId("me.oneledger.business.weekly"), undefined);
  assertEquals([APPLE_GROUP_LEVEL.business, APPLE_GROUP_LEVEL.vip, APPLE_GROUP_LEVEL.personal], [1, 2, 3]);
});

Deno.test("pricing: prepared version is approved, annual is ten months, weekly/monthly unchanged", () => {
  const p = PREPARED_2027_ANNUAL.pricesRwf;
  assertEquals(isPublishable(PREPARED_2027_ANNUAL), true);
  for (const plan of ["personal", "vip", "business"] as const) {
    assertEquals(p[`${plan}_yearly`], 10 * p[`${plan}_monthly`]);
  }
  assertEquals([p.personal_weekly, p.personal_monthly, p.vip_weekly, p.vip_monthly, p.business_monthly], [1500, 4000, 3000, 6000, 15000]);
  assertEquals(Object.keys(p).length, 8);
});

const status = (o: Partial<BillingEvent>) => {
  const t = toVerifiedEvent(ev(o));
  return t.apply ? [t.args.status, t.args.periodEnd] : [t.reason];
};

Deno.test("lifecycle: every product maps purchase and renewal to active access", () => {
  for (const p of PRODUCTS) {
    assertEquals(status({ productKey: p.key }), ["active", T("31")]);
    assertEquals(status({ productKey: p.key, kind: "renewal" }), ["active", T("31")]);
  }
});

Deno.test("lifecycle: trial, auto-renew off, grace, retry, expiry, refund, revoke", () => {
  assertEquals(status({ isTrial: true, periodEnd: T("08") }), ["trialing", T("08")]);
  assertEquals(status({ kind: "auto_renew_changed", autoRenew: false }), ["cancelled", T("31")]);
  assertEquals(status({ kind: "auto_renew_changed", autoRenew: true }), ["active", T("31")]);
  // Grace: access continues to the grace end, expressed as active with that end.
  assertEquals(status({ kind: "renewal_failed", occurredAt: T("31"), graceEnd: "2027-02-05T00:00:00.000Z" }), ["active", "2027-02-05T00:00:00.000Z"]);
  // Changing auto-renew during grace must not end access: the paid period itself is already over.
  const grace = { kind: "auto_renew_changed", occurredAt: "2027-02-02T00:00:00.000Z", graceEnd: "2027-02-05T00:00:00.000Z" } as const;
  assertEquals(status({ ...grace, autoRenew: false }), ["cancelled", "2027-02-05T00:00:00.000Z"]);
  assertEquals(status({ ...grace, autoRenew: true }), ["active", "2027-02-05T00:00:00.000Z"]);
  assertEquals(status({ ...grace, autoRenew: false, occurredAt: "2027-02-06T00:00:00.000Z" }), ["cancelled", T("31")], "a grace that is over gives nothing");
  // No grace, or grace already over: billing retry holds the slot and grants nothing.
  assertEquals(status({ kind: "renewal_failed", occurredAt: T("31") }), ["past_due", T("31")]);
  assertEquals(status({ kind: "renewal_failed", occurredAt: T("31"), graceEnd: T("30") }), ["past_due", T("31")]);
  assertEquals(status({ kind: "grace_expired" }), ["past_due", T("31")]);
  assertEquals(status({ kind: "expired" }), ["expired", T("31")]);
  assertEquals(status({ kind: "refund" }), ["refunded", T("31")]);
  assertEquals(status({ kind: "revoke" }), ["revoked", T("31")]);
});

Deno.test("lifecycle: upgrades apply now, downgrades wait for the renewal, missing dates never apply", () => {
  assertEquals(status({ kind: "product_changed", productKey: "business_yearly" }), ["active", T("31")]);
  assertEquals(status({ kind: "renewal_pref_changed" }), ["no_state_change"]);
  assertEquals(status({ periodEnd: null }), ["missing_period"]);
  assertEquals(status({ kind: "expired", periodEnd: null }), ["expired", null]);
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
  assertEquals(showTrialOffer({ provider: "apple", plan: "vip", storeKitEligible: true }), true);
  assertEquals(showTrialOffer({ provider: "apple", plan: "vip", storeKitEligible: false }), false);
  assertEquals(showTrialOffer({ provider: "apple", plan: "vip", storeKitEligible: null }), false);
  assertEquals(showTrialOffer({ provider: "apple", plan: "business", storeKitEligible: true }), true);
  assertEquals([planHasTrial("personal"), planHasTrial("vip"), planHasTrial("business")], [true, true, true]);
  assertEquals(showTrialOffer({ provider: "irembo", plan: "personal", history: [rec({ provider: "apple" })], userId: "u1", workspaceId: null }), false);
  assertEquals(auditAppleTrial([rec({ provider: "irembo", originalTransactionId: null })], { userId: "u1", workspaceId: "w1", originalTransactionId: "o2" }), "user_already_trialed");
  assertEquals(auditAppleTrial([rec({})], { userId: "u1", workspaceId: "w1", originalTransactionId: "o1" }), null);
});

Deno.test("reconcile: reports every kind of drift and nothing when in sync", () => {
  const a = { provider: "apple" as const, subscriptionRef: "a", status: "active" as const, productKey: "vip_monthly" as const, periodEnd: T("31") };
  const b = { ...a, subscriptionRef: "b" };
  assertEquals(reconcile([a], [a]), []);
  assertEquals(reconcile([a], [{ ...a, status: "expired" }]).map((d) => d.kind), ["status_mismatch"]);
  assertEquals(reconcile([a], [{ ...a, productKey: "vip_yearly", periodEnd: null }]).map((d) => d.kind), ["product_mismatch", "period_mismatch"]);
  assertEquals(reconcile([], [a]).map((d) => d.kind), ["missing_local"]);
  assertEquals(reconcile([a, b], [a]).map((d) => `${d.kind}:${d.subscriptionRef}`), ["missing_remote:b"]);
  assertEquals(reconcile([{ ...a, status: "expired" }, { ...b, status: "refunded" }], []), []);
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


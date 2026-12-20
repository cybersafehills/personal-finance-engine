import { assertEquals } from "jsr:@std/assert@1";
import { toVerifiedEvent } from "../../shared/billing/lifecycle.ts";
import { GOOGLE_RTDN, googleAdapter, periodEndFor, unconfiguredAdapter, type GoogleSubscription } from "../../shared/billing/providers.ts";

// SYNTHETIC fixtures written from Google's documented field names; not real Play data.
const resolve = (id: string) => (id === "g.vip.monthly" ? ("vip_monthly" as const) : undefined);
const sub = (o: Partial<GoogleSubscription> = {}): GoogleSubscription => ({
  subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", startTime: "2027-01-01T00:00:00Z", latestOrderId: "GPA.1",
  lineItems: [{ productId: "g.vip.monthly", expiryTime: "2027-02-01T00:00:00Z", autoRenewingPlan: { autoRenewEnabled: true } }],
  externalAccountIdentifiers: { obfuscatedExternalAccountId: "tok" }, ...o,
});
const rtdn = (notificationType: number) => ({ eventTimeMillis: String(Date.parse("2027-01-01T00:00:00Z")), messageId: `m${notificationType}`, notificationType, purchaseToken: "pt1" });
const adapter = googleAdapter(resolve);
const status = (n: number, s: GoogleSubscription = sub()) => {
  const r = adapter.normalize({ rtdn: rtdn(n), subscription: s }, { now: new Date() });
  if (!r.ok) return r.reason;
  const t = toVerifiedEvent(r.event);
  return t.apply ? t.args.status : t.reason;
};

Deno.test("google: notification types map into the shared lifecycle", () => {
  assertEquals(status(GOOGLE_RTDN.PURCHASED), "active");
  assertEquals(status(GOOGLE_RTDN.RENEWED), "active");
  assertEquals(status(GOOGLE_RTDN.CANCELED), "cancelled");
  assertEquals(status(GOOGLE_RTDN.EXPIRED), "expired");
  assertEquals(status(GOOGLE_RTDN.REVOKED), "revoked");
  assertEquals(status(GOOGLE_RTDN.ON_HOLD), "past_due");
  assertEquals(status(GOOGLE_RTDN.PRICE_CHANGE_CONFIRMED), "ignored_type");
});

Deno.test("google: grace keeps access to the expiry, trial offers are trialing, unknown products are refused", () => {
  assertEquals(status(GOOGLE_RTDN.IN_GRACE_PERIOD, sub({ subscriptionState: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" })), "active");
  const trial = sub({ lineItems: [{ productId: "g.vip.monthly", expiryTime: "2027-01-08T00:00:00Z", offerDetails: { offerTags: ["free-trial"] } }] });
  assertEquals(status(GOOGLE_RTDN.PURCHASED, trial), "trialing");
  assertEquals(status(GOOGLE_RTDN.PURCHASED, sub({ lineItems: [{ productId: "other", expiryTime: "2027-02-01T00:00:00Z" }] })), "unknown_product");
  assertEquals(status(GOOGLE_RTDN.PURCHASED, sub({ lineItems: [{ productId: "g.vip.monthly" }] })), "missing_dates");
});

Deno.test("irembo and any unconfirmed provider refuse rather than guess", () => {
  assertEquals(unconfiguredAdapter("irembo").normalize({}, { now: new Date() }), { ok: false, reason: "irembo_contract_unconfirmed" });
});

Deno.test("period arithmetic for payment-reporting providers", () => {
  const s = new Date("2027-01-31T00:00:00Z");
  assertEquals(periodEndFor("weekly", s).toISOString(), "2027-02-07T00:00:00.000Z");
  assertEquals(periodEndFor("yearly", new Date("2027-01-01T00:00:00Z")).toISOString(), "2028-01-01T00:00:00.000Z");
  assertEquals(periodEndFor("monthly", new Date("2027-01-01T00:00:00Z")).toISOString(), "2027-02-01T00:00:00.000Z");
});

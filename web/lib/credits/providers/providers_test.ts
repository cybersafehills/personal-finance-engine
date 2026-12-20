import { assertEquals } from "jsr:@std/assert@1";
import type { CreditPurchaseStore, PackPurchase } from "../purchases.ts";
import { GOOGLE_PLAY_ENV, googlePlayConfigFromEnv, mapGoogleProductPurchase, processGooglePackPurchase, type GooglePlayVerifier } from "./google-play.ts";
import { IREMBO_PAY_ENV, iremboPayConfigFromEnv, mapIremboPaidInvoice, processIremboPayWebhook, type IremboPayGateway } from "./irembo-pay.ts";

const USER = "6f1f1c1e-0000-4000-8000-000000000001";
const granted: PackPurchase[] = [];
const store: CreditPurchaseStore = {
  packsForSale: async () => ({ on: true, packs: [], productIds: [] }),
  grant: async (p) => { granted.push(p); return { status: "granted", credits: 50, balance: 50 }; },
  refund: async () => ({ status: "refunded", removed: 0 }),
};
const googleEnv = { CREDIT_PURCHASES_GOOGLE_ENABLED: "true", GOOGLE_PLAY_PACKAGE_NAME: "me.oneledger.companion", GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: "{}", GOOGLE_PLAY_RTDN_AUDIENCE: "aud" };
const iremboEnv = { CREDIT_PURCHASES_IREMBO_ENABLED: "true", IREMBOPAY_API_BASE_URL: "https://example.test", IREMBOPAY_SECRET_KEY: "k", IREMBOPAY_WEBHOOK_SECRET: "w" };

Deno.test("google play: names every missing env var and refuses as not configured", async () => {
  assertEquals(googlePlayConfigFromEnv({}), { ok: false, missing: [...GOOGLE_PLAY_ENV] });
  assertEquals(googlePlayConfigFromEnv({ ...googleEnv, CREDIT_PURCHASES_GOOGLE_ENABLED: "yes" }), { ok: false, missing: ["CREDIT_PURCHASES_GOOGLE_ENABLED"] });
  const r = await processGooglePackPurchase({ productId: "p", purchaseToken: "t" }, { env: {}, store, userId: USER });
  assertEquals(r.status, "not_configured");
});

Deno.test("google play: with the env set but no verifier written, still not configured and nothing granted", async () => {
  granted.length = 0;
  const r = await processGooglePackPurchase({ productId: "p", purchaseToken: "t" }, { env: googleEnv, store, userId: USER });
  assertEquals(r, { status: "not_configured", missing: ["google_play_verifier (not implemented)"] });
  assertEquals(granted.length, 0);
});

Deno.test("google play: mapping a ProductPurchase", () => {
  const ctx = { userId: USER, productId: "credits_50" };
  assertEquals(mapGoogleProductPurchase({ purchaseState: 0, orderId: "GPA.1", obfuscatedExternalAccountId: USER.toUpperCase() }, ctx),
    { ok: true, purchase: { provider: "google", userId: USER, productId: "credits_50", transactionRef: "GPA.1", environment: "production", revoked: false } });
  assertEquals(mapGoogleProductPurchase({ purchaseState: 0, orderId: "GPA.2", purchaseType: 0, obfuscatedExternalAccountId: USER }, ctx).ok && "sandbox", "sandbox");
  const voided = mapGoogleProductPurchase({ purchaseState: 1, orderId: "GPA.3", obfuscatedExternalAccountId: USER }, ctx);
  assertEquals(voided.ok && voided.purchase.revoked, true);
  assertEquals(mapGoogleProductPurchase({ purchaseState: 2, orderId: "GPA.4", obfuscatedExternalAccountId: USER }, ctx), { ok: false, reason: "pending" });
  assertEquals(mapGoogleProductPurchase({ purchaseState: 0, obfuscatedExternalAccountId: USER }, ctx), { ok: false, reason: "no_order" });
  assertEquals(mapGoogleProductPurchase({ purchaseState: 0, orderId: "GPA.5", obfuscatedExternalAccountId: "someone-else" }, ctx), { ok: false, reason: "not_this_account" });
  assertEquals(mapGoogleProductPurchase({ orderId: "GPA.6", obfuscatedExternalAccountId: USER }, ctx), { ok: false, reason: "not_purchased" });
});

Deno.test("google play: a verified purchase goes through the shared grant path", async () => {
  granted.length = 0;
  const verifier: GooglePlayVerifier = { productPurchase: async () => ({ purchaseState: 0, orderId: "GPA.9", obfuscatedExternalAccountId: USER }) };
  const r = await processGooglePackPurchase({ productId: "credits_50", purchaseToken: "t" }, { env: googleEnv, verifier, store, userId: USER });
  assertEquals(r.status, "granted");
  assertEquals(granted[0].transactionRef, "GPA.9");
});

Deno.test("irembopay: names every missing env var and refuses as not configured", async () => {
  assertEquals(iremboPayConfigFromEnv({}), { ok: false, missing: [...IREMBO_PAY_ENV] });
  assertEquals((await processIremboPayWebhook("{}", new Headers(), { env: {}, store })).status, "not_configured");
  assertEquals(await processIremboPayWebhook("{}", new Headers(), { env: iremboEnv, store }),
    { status: "not_configured", missing: ["irembopay_gateway (not implemented: API not confirmed)"] });
});

Deno.test("irembopay: mapping a verified invoice, and a bad signature never grants", async () => {
  const base = { providerRef: "IP-1", status: "paid" as const, userId: USER, productId: "credits_50", test: false };
  assertEquals(mapIremboPaidInvoice(base), { ok: true, purchase: { provider: "irembo", userId: USER, productId: "credits_50", transactionRef: "IP-1", environment: "production", revoked: false } });
  const reversed = mapIremboPaidInvoice({ ...base, status: "reversed", test: true });
  assertEquals(reversed.ok && [reversed.purchase.revoked, reversed.purchase.environment], [true, "sandbox"]);
  assertEquals(mapIremboPaidInvoice({ ...base, status: "pending" }), { ok: false, reason: "not_paid" });
  assertEquals(mapIremboPaidInvoice({ ...base, userId: "" }), { ok: false, reason: "malformed" });
  granted.length = 0;
  const gateway: IremboPayGateway = { createCheckout: async () => ({ checkoutUrl: "", providerRef: "" }), verifyWebhook: async () => null };
  assertEquals(await processIremboPayWebhook("{}", new Headers(), { env: iremboEnv, gateway, store }), { status: "not_granted", reason: "bad_signature" });
  const good: IremboPayGateway = { ...gateway, verifyWebhook: async () => base };
  assertEquals((await processIremboPayWebhook("{}", new Headers(), { env: iremboEnv, gateway: good, store })).status, "granted");
  assertEquals(granted.length, 1);
});

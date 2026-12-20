import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import type { AppleVerifier } from "../billing/apple-types.ts";
import { processAppleNotification, type BillingStore } from "../billing/process-apple.ts";
import {
  applyApplePackNotification, grantPackPurchase, processApplePackTransaction, purchaseRefusalMessage,
  type CreditPurchaseStore, type PackPurchase,
} from "./purchases.ts";

const BUNDLE = "me.oneledger.app";
const USER = "6f1f1c1e-0000-4000-8000-000000000001";
const OTHER = "6f1f1c1e-0000-4000-8000-000000000002";
// Test "JWS" = JSON; anything else fails verification.
const one = async (jws: string) => jws.startsWith("{") ? { ok: true as const, payload: JSON.parse(jws) as unknown } : { ok: false as const, reason: "bad_signature" };
const verify: AppleVerifier = { notification: one, transaction: one, renewal: one };

/** An in-memory stand-in for credit_purchase_grant / credit_purchase_refund with the same rules. */
function fakeStore(o: { creditsOn?: boolean; providerOn?: boolean; sandbox?: boolean; packs?: Record<string, { credits: number; active: boolean }> } = {}) {
  const packs = o.packs ?? { "me.oneledger.credits.50": { credits: 50, active: true }, "me.oneledger.credits.old": { credits: 10, active: false } };
  const purchases = new Map<string, { userId: string | null; status: "granted" | "refunded"; credits: number }>();
  const balances = new Map<string, number>();
  const calls: string[] = [];
  const store: CreditPurchaseStore = {
    packsForSale: async () => ({ on: true, packs: [], productIds: Object.keys(packs) }),
    async grant(p: PackPurchase) {
      calls.push(`grant:${p.transactionRef}`);
      const key = `${p.provider}:${p.transactionRef}`;
      const seen = purchases.get(key);
      if (seen) {
        if (seen.userId && seen.userId !== p.userId) throw { message: "belongs_to_another_account" };
        return { status: seen.status === "granted" ? "duplicate" : "refunded", credits: seen.credits, balance: balances.get(p.userId) ?? 0 };
      }
      if (o.creditsOn === false) throw { message: "credits_disabled" };
      if (o.providerOn === false) throw { message: "purchases_disabled" };
      if (p.environment === "sandbox" && !o.sandbox) throw { message: "sandbox_disabled" };
      const pack = packs[p.productId];
      if (!pack) throw { message: "unknown_pack" };
      if (!pack.active) throw { message: "pack_inactive" };
      if (p.revoked) { purchases.set(key, { userId: p.userId, status: "refunded", credits: 0 }); return { status: "refunded", credits: 0, balance: balances.get(p.userId) ?? 0 }; }
      purchases.set(key, { userId: p.userId, status: "granted", credits: pack.credits });
      balances.set(p.userId, (balances.get(p.userId) ?? 0) + pack.credits);
      return { status: "granted", credits: pack.credits, balance: balances.get(p.userId)! };
    },
    async refund(r) {
      calls.push(`refund:${r.transactionRef}`);
      const key = `${r.provider}:${r.transactionRef}`;
      const seen = purchases.get(key);
      if (!seen) { purchases.set(key, { userId: r.userId, status: "refunded", credits: 0 }); return { status: "recorded", removed: 0 }; }
      if (seen.status === "refunded") return { status: "duplicate", removed: 0 };
      const removed = Math.min(seen.credits, balances.get(seen.userId!) ?? 0);
      balances.set(seen.userId!, (balances.get(seen.userId!) ?? 0) - removed);
      seen.status = "refunded";
      return { status: "refunded", removed };
    },
  };
  return { store, balances, calls };
}

const tx = (o: Record<string, unknown> = {}) => JSON.stringify({
  transactionId: "2000000001", originalTransactionId: "2000000001", productId: "me.oneledger.credits.50", bundleId: BUNDLE,
  appAccountToken: USER, environment: "Production", type: "Consumable", purchaseDate: Date.parse("2027-01-01T00:00:00Z"), ...o,
});
const submit = (f: ReturnType<typeof fakeStore>, jws: string, userId = USER) =>
  processApplePackTransaction(jws, { verify, store: f.store, expectedBundleId: BUNDLE, userId });

Deno.test("apple pack: a verified purchase is granted once; a replay is a duplicate", async () => {
  const f = fakeStore();
  assertEquals((await submit(f, tx())).status, "granted");
  assertEquals((await submit(f, tx())).status, "duplicate");
  assertEquals(f.balances.get(USER), 50);
});

Deno.test("apple pack: the token must be the caller (case-insensitive); another person's purchase is refused", async () => {
  const f = fakeStore();
  assertEquals((await submit(f, tx({ appAccountToken: USER.toUpperCase() }))).status, "granted");
  assertEquals(await submit(f, tx({ transactionId: "2000000002" }), OTHER), { status: "refused", reason: "belongs_to_another_account" });
  assertEquals((await submit(f, tx({ transactionId: "2000000003", appAccountToken: undefined }))), { status: "rejected", reason: "no_account_token" });
  assertEquals(f.calls, ["grant:2000000001"]);
});

Deno.test("apple pack: bad signature, other bundle or unknown environment never reach the database", async () => {
  const f = fakeStore();
  assertEquals((await submit(f, "not-signed")).status, "rejected");
  assertEquals((await submit(f, tx({ bundleId: "other.app" }))).status, "rejected");
  assertEquals((await submit(f, tx({ environment: "Xcode" }))).status, "rejected");
  assertEquals(f.calls, []);
});

Deno.test("apple pack: refused while credits or purchases are off, for unknown or inactive packs, and sandbox", async () => {
  assertEquals(await submit(fakeStore({ creditsOn: false }), tx()), { status: "refused", reason: "credits_disabled" });
  assertEquals(await submit(fakeStore({ providerOn: false }), tx()), { status: "refused", reason: "purchases_disabled" });
  assertEquals(await submit(fakeStore(), tx({ productId: "me.oneledger.unknown" })), { status: "refused", reason: "unknown_pack" });
  assertEquals(await submit(fakeStore(), tx({ productId: "me.oneledger.credits.old" })), { status: "refused", reason: "pack_inactive" });
  assertEquals(await submit(fakeStore(), tx({ environment: "Sandbox" })), { status: "refused", reason: "sandbox_disabled" });
  assertEquals((await submit(fakeStore({ sandbox: true }), tx({ environment: "Sandbox" }))).status, "granted");
});

Deno.test("apple pack: a revoked transaction is recorded, never granted", async () => {
  const f = fakeStore();
  assertEquals((await submit(f, tx({ revocationDate: Date.parse("2027-01-02T00:00:00Z") }))).status, "refunded");
  assertEquals((await submit(f, tx())).status, "refunded");
  assertEquals(f.balances.get(USER) ?? 0, 0);
});

Deno.test("grant path: a transient database error is thrown so the caller retries", async () => {
  const store = { ...fakeStore().store, grant: () => Promise.reject({ message: "connection reset" }) };
  await assertRejects(() => grantPackPurchase({ provider: "apple", userId: USER, productId: "x", transactionRef: "t", environment: "production", revoked: false }, store));
});

Deno.test("refusal messages never show internals and never ask to buy again", () => {
  for (const r of ["credits_disabled", "purchases_disabled", "sandbox_disabled", "unknown_pack", "pack_inactive"] as const) {
    assertEquals(purchaseRefusalMessage(r).includes("won't be charged again"), true);
  }
  assertEquals(purchaseRefusalMessage("belongs_to_another_account").includes("different OneLedger account"), true);
});

Deno.test("apple pack notification: refund removes the unspent part; a refund before the purchase blocks the later grant", async () => {
  const f = fakeStore();
  await submit(f, tx());
  const t = JSON.parse(tx());
  assertEquals(await applyApplePackNotification({ notificationType: "REFUND" }, t, f.store), { status: "refunded", detail: "removed:50" });
  assertEquals((await applyApplePackNotification({ notificationType: "REFUND" }, t, f.store)).status, "duplicate");
  const early = { ...t, transactionId: "2000000009" };
  assertEquals((await applyApplePackNotification({ notificationType: "REVOKE" }, early, f.store)).status, "recorded");
  assertEquals((await submit(f, tx({ transactionId: "2000000009" }))).status, "refunded");
  assertEquals((await applyApplePackNotification({ notificationType: "CONSUMPTION_REQUEST" }, t, f.store)).status, "skipped");
});

Deno.test("apple pack notification: ONE_TIME_CHARGE grants to the person named by the token", async () => {
  const f = fakeStore();
  assertEquals((await applyApplePackNotification({ notificationType: "ONE_TIME_CHARGE" }, JSON.parse(tx()), f.store)).status, "granted");
  assertEquals((await submit(f, tx())).status, "duplicate");
  assertEquals((await applyApplePackNotification({ notificationType: "ONE_TIME_CHARGE" }, JSON.parse(tx({ transactionId: "3", appAccountToken: "x" })), f.store)).status, "skipped");
});

// The App Store notification endpoint: a pack refund must reach the credits ledger, not be dropped as
// an unknown subscription product, and must work while subscriptions are off.
const notif = (type: string, t: string) => JSON.stringify({ notificationType: type, notificationUUID: `n-${type}`, signedDate: Date.parse("2027-01-03T00:00:00Z"),
  data: { bundleId: BUNDLE, environment: "Production", signedTransactionInfo: t } });
const noBilling = new Proxy({}, { get: () => () => { throw new Error("billing store must not be used for a credit pack"); } }) as unknown as BillingStore;

Deno.test("notifications: a pack refund goes to the credits ledger even with subscriptions off", async () => {
  const f = fakeStore();
  await submit(f, tx());
  const r = await processAppleNotification(notif("REFUND", tx()), { verify, store: noBilling, expectedBundleId: BUNDLE, credits: f.store, subscriptionsOn: false });
  assertEquals(r, { status: "applied", detail: "credit_pack:removed:50" });
  assertEquals(f.balances.get(USER), 0);
});

Deno.test("notifications: with subscriptions off, a subscription notification is acknowledged and ignored", async () => {
  const f = fakeStore();
  const sub = tx({ productId: "me.oneledger.personal.monthly", appAccountToken: "tok1", expiresDate: Date.parse("2027-02-01T00:00:00Z") });
  assertEquals(await processAppleNotification(notif("SUBSCRIBED", sub), { verify, store: noBilling, expectedBundleId: BUNDLE, credits: f.store, subscriptionsOn: false }),
    { status: "skipped", detail: "subscriptions_off" });
});

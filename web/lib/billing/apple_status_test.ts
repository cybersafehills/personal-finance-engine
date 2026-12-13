import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import type { AppleVerifier } from "./apple-types.ts";
import { claimedEnvironment, gateEnvironment } from "./apple-env.ts";
import { fetchAppleStatuses, remoteFromAppleStatus } from "./apple-status.ts";

const NOW = new Date("2027-01-15T00:00:00Z");
const tx = (o = {}) => ({ transactionId: "t1", originalTransactionId: "o1", productId: "me.oneledger.vip.monthly",
  purchaseDate: Date.parse("2027-01-01T00:00:00Z"), expiresDate: Date.parse("2027-02-01T00:00:00Z"), environment: "Production", ...o });

Deno.test("status: Apple's five statuses map to the states OneLedger stores", () => {
  const r = (status: number, renewal = null as object | null, t = tx()) => remoteFromAppleStatus(status, t, renewal, NOW);
  assertEquals(r(1)?.status, "active");
  assertEquals(r(1, { autoRenewStatus: 0 })?.status, "cancelled");
  assertEquals(r(1, null, tx({ offerType: 1, offerDiscountType: "FREE_TRIAL" }))?.status, "trialing");
  assertEquals(r(2)?.status, "expired");
  assertEquals(r(3)?.status, "past_due");
  const grace = r(4, { gracePeriodExpiresDate: Date.parse("2027-01-20T00:00:00Z") });
  assertEquals([grace?.status, grace?.periodEnd], ["active", "2027-01-20T00:00:00.000Z"]);
  assertEquals(r(5)?.status, "revoked");
  assertEquals(r(9), null);
  assertEquals(r(1, null, tx({ productId: "other.app" })), null);
});

Deno.test("status: fetch verifies every signed item, skips unverifiable ones, and retries transient failures", async () => {
  const ok = async (j: string) => j.startsWith("{") ? { ok: true as const, payload: JSON.parse(j) as unknown } : { ok: false as const, reason: "bad" };
  const verify: AppleVerifier = { notification: ok, transaction: ok, renewal: ok };
  const client = { getAllSubscriptionStatuses: async () => ({ data: [{ lastTransactions: [
    { status: 1, signedTransactionInfo: JSON.stringify(tx()), signedRenewalInfo: JSON.stringify({ autoRenewStatus: 1 }) },
    { status: 1, signedTransactionInfo: "forged" },
  ] }] }) };
  const out = await fetchAppleStatuses({ client, verify, now: NOW }, "o1");
  assertEquals(out.map((r) => [r.subscriptionRef, r.status]), [["o1", "active"]]);
  const flaky: AppleVerifier = { ...verify, transaction: async () => ({ ok: false as const, reason: "net", retryable: true }) };
  await assertRejects(() => fetchAppleStatuses({ client, verify: flaky, now: NOW }, "o1"));
});

Deno.test("environment: routing and gating keep sandbox and production apart", () => {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  assertEquals(claimedEnvironment(`h.${b64({ data: { environment: "Sandbox" } })}.s`), "Sandbox");
  assertEquals(claimedEnvironment(`h.${b64({ environment: "Production" })}.s`), "Production");
  assertEquals(claimedEnvironment(`h.${b64({ environment: "Xcode" })}.s`), null);
  assertEquals(claimedEnvironment("garbage"), null);
  const c = { hasRoots: true, allowSandbox: false, hasAppAppleId: true };
  assertEquals(gateEnvironment("Sandbox", c), "sandbox_not_allowed");
  assertEquals(gateEnvironment("Sandbox", { ...c, allowSandbox: true }), "ok");
  assertEquals(gateEnvironment("Production", { ...c, hasAppAppleId: false }), "app_apple_id_missing");
  assertEquals(gateEnvironment("Production", { ...c, hasRoots: false }), "no_pinned_root");
  assertEquals(gateEnvironment(null, c), "unknown_environment");
  assertEquals(gateEnvironment("Production", c), "ok");
});

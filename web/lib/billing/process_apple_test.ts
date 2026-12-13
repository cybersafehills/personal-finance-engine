import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import type { TrialRecord } from "../../shared/billing/trials.ts";
import type { VerifiedEventArgs } from "../../shared/billing/lifecycle.ts";
import { processAppleClientTransaction, processAppleNotification, type BillingStore, type LedgerRow, type Verifier } from "./process-apple.ts";

const BUNDLE = "me.oneledger.app";
// Test "JWS" = JSON; anything else fails verification. Real signature checks: apple_jws_test.ts.
const verify: Verifier = async <T>(jws: string) => jws.startsWith("{") ? { ok: true as const, payload: JSON.parse(jws) as T } : { ok: false as const, reason: "bad_signature" };

type Opts = { intents?: Record<string, { userId: string; workspaceId: string }>; trials?: TrialRecord[]; refuse?: (a: VerifiedEventArgs, n: number) => string | null };
function fake(opts: Opts = {}) {
  const intents = opts.intents ?? { tok1: { userId: "u1", workspaceId: "w1" } };
  const seen = new Set<string>();
  const applied: VerifiedEventArgs[] = [];
  const ledger: LedgerRow[] = [];
  const audit: { action: string; detail: Record<string, unknown> }[] = [];
  let calls = 0;
  const store: BillingStore = {
    applyVerified: async ({ intentId, args }) => {
      calls++;
      const why = opts.refuse?.(args, calls);
      if (why) throw { message: why };
      if (!intents[intentId]) throw { message: "unknown_purchase_intent" };
      if (seen.has(args.eventId)) return "duplicate";
      seen.add(args.eventId); applied.push(args);
      return "applied";
    },
    intentOwner: async (id) => intents[id] ?? null,
    trialHistory: async () => opts.trials ?? [],
    recordLedger: async (r) => { ledger.push(r); },
    audit: async (e) => { audit.push(e); },
  };
  return { store, applied, ledger, audit };
}

const tx = (o = {}) => ({ transactionId: "t1", originalTransactionId: "o1", productId: "me.oneledger.personal.monthly",
  purchaseDate: Date.parse("2027-01-01T00:00:00Z"), expiresDate: Date.parse("2027-02-01T00:00:00Z"), bundleId: BUNDLE,
  appAccountToken: "tok1", environment: "Production", ...o });
const notif = (type: string, uuid: string, t: object | null, extra: object = {}, subtype?: string) => JSON.stringify({
  notificationType: type, subtype, notificationUUID: uuid, signedDate: Date.parse("2027-01-01T00:00:00Z"),
  data: { bundleId: BUNDLE, environment: "Production", signedTransactionInfo: t ? JSON.stringify(t) : undefined, ...extra },
});
const run = (f: ReturnType<typeof fake>, payload: string) => processAppleNotification(payload, { verify, store: f.store, expectedBundleId: BUNDLE });

Deno.test("process: a verified purchase goes through the database boundary and writes the ledger and audit", async () => {
  const f = fake();
  assertEquals((await run(f, notif("SUBSCRIBED", "n1", tx()))).status, "applied");
  assertEquals(f.applied[0], { eventId: "n1", subscriptionRef: "o1", productId: "personal_monthly", status: "active", periodEnd: "2027-02-01T00:00:00.000Z", occurredAt: "2027-01-01T00:00:00.000Z" });
  assertEquals(f.ledger.length, 1);
  assertEquals(f.audit.map((a) => a.action), ["event:purchase"]);
});

Deno.test("process: a replayed notification is a duplicate and writes nothing twice", async () => {
  const f = fake();
  await run(f, notif("SUBSCRIBED", "n1", tx()));
  assertEquals((await run(f, notif("SUBSCRIBED", "n1", tx()))).status, "duplicate");
  assertEquals([f.applied.length, f.ledger.length], [1, 1]);
});

Deno.test("process: bad signatures and a foreign bundle are rejected before the database is touched", async () => {
  const f = fake();
  assertEquals(await run(f, "forged"), { status: "rejected", reason: "signature:bad_signature" });
  const foreign = JSON.stringify({ notificationType: "SUBSCRIBED", notificationUUID: "n9", signedDate: 1, data: { bundleId: "evil.app" } });
  assertEquals(await run(f, foreign), { status: "rejected", reason: "bundle_mismatch" });
  assertEquals(await run(f, notif("SUBSCRIBED", "n8", null, { signedTransactionInfo: "forged" })), { status: "rejected", reason: "transaction:bad_signature" });
  assertEquals(f.applied.length, 0);
});

Deno.test("process: every product, including Business yearly, goes through grace, retry and expiry", async () => {
  for (const [i, p] of ["personal_weekly", "personal_monthly", "personal_yearly", "vip_weekly", "vip_monthly", "vip_yearly", "business_monthly", "business_yearly"].entries()) {
    const f = fake();
    const t = tx({ productId: `me.oneledger.${p.replace("_", ".")}` });
    await run(f, notif("SUBSCRIBED", `a${i}`, t));
    await run(f, notif("DID_FAIL_TO_RENEW", `b${i}`, t, { signedRenewalInfo: JSON.stringify({ gracePeriodExpiresDate: Date.parse("2027-02-05T00:00:00Z") }) }, "GRACE_PERIOD"));
    await run(f, notif("GRACE_PERIOD_EXPIRED", `c${i}`, t));
    await run(f, notif("EXPIRED", `d${i}`, t));
    assertEquals(f.applied.map((a) => a.status), ["active", "active", "past_due", "expired"]);
    assertEquals(f.applied[1].periodEnd, "2027-02-05T00:00:00.000Z");
    assert(f.applied.every((a) => a.productId === p));
  }
});

Deno.test("process: refund and revoke record the right statuses", async () => {
  const f = fake();
  await run(f, notif("REFUND", "r1", tx()));
  await run(f, notif("REVOKE", "r2", tx()));
  assertEquals(f.applied.map((a) => a.status), ["refunded", "revoked"]);
});

Deno.test("process: a notification without an account token cannot be attributed and is audited, not applied", async () => {
  const f = fake();
  assertEquals(await run(f, notif("DID_RENEW", "n1", tx({ appAccountToken: undefined }))), { status: "skipped", detail: "no_account_token" });
  assertEquals(f.applied.length, 0);
  assertEquals(f.audit[0].action, "skipped:no_account_token");
});

Deno.test("trial: Apple's trial is honoured; a database refusal downgrades it to active and flags it for review", async () => {
  const prior: TrialRecord = { provider: "irembo", userId: "u1", workspaceId: "w0", originalTransactionId: null, productKey: "vip_monthly", startedAt: "2026-12-01T00:00:00.000Z" };
  const f = fake({ trials: [prior], refuse: (a) => (a.status === "trialing" ? "trial_already_used" : null) });
  const r = await run(f, notif("SUBSCRIBED", "n1", tx({ offerType: 1, offerDiscountType: "FREE_TRIAL", expiresDate: Date.parse("2027-01-08T00:00:00Z") })));
  assertEquals(r.status, "applied");
  assertEquals(f.applied[0].status, "active");
  assertEquals(f.audit.at(-1)!.detail.trial_conflict, "user_already_trialed");
  assertEquals(f.audit.at(-1)!.detail.needs_review, true);
});

Deno.test("trial: a first trial is recorded as trialing with no conflict flag", async () => {
  const f = fake();
  await run(f, notif("SUBSCRIBED", "n1", tx({ offerType: 1, offerDiscountType: "FREE_TRIAL", expiresDate: Date.parse("2027-01-08T00:00:00Z") })));
  assertEquals(f.applied[0].status, "trialing");
  assertEquals(f.audit.at(-1)!.detail.trial_conflict, undefined);
});

Deno.test("process: ownership conflicts and duplicate subscriptions for a Space are skipped for review, never retried forever", async () => {
  for (const [msg, detail] of [["subscription_ownership_conflict", "subscription_ownership_conflict"], ["unknown_purchase_intent", "unknown_purchase_intent"], ["duplicate key value violates unique constraint \"one_current_subscription_per_space\"", "duplicate_subscription_for_space"]] as const) {
    const f = fake({ refuse: () => msg });
    assertEquals(await run(f, notif("SUBSCRIBED", "n1", tx())), { status: "skipped", detail });
    assertEquals(f.audit[0].detail.needs_review, true);
  }
});

Deno.test("process: transient failures and a disabled provider propagate so Apple retries", async () => {
  for (const msg of ["billing_unavailable", "connection reset"]) {
    await assertRejects(() => run(fake({ refuse: () => msg }), notif("SUBSCRIBED", "n1", tx())));
  }
});

Deno.test("client transaction: bound to the signed-in user's own intent, verified, idempotent", async () => {
  const f = fake();
  const d = { verify, store: f.store, expectedBundleId: BUNDLE, userId: "u1" };
  assertEquals((await processAppleClientTransaction(JSON.stringify(tx()), d)).status, "applied");
  assertEquals((await processAppleClientTransaction(JSON.stringify(tx()), d)).status, "duplicate");
  assertEquals(await processAppleClientTransaction(JSON.stringify(tx()), { ...d, userId: "u2" }), { status: "rejected", reason: "intent_belongs_to_another_user" });
  assertEquals(await processAppleClientTransaction(JSON.stringify(tx({ appAccountToken: undefined })), d), { status: "rejected", reason: "missing_account_token" });
  assertEquals(await processAppleClientTransaction(JSON.stringify(tx({ appAccountToken: "nope" })), d), { status: "rejected", reason: "unknown_purchase_intent" });
  assertEquals(await processAppleClientTransaction("forged", d), { status: "rejected", reason: "signature:bad_signature" });
  assertEquals(await processAppleClientTransaction(JSON.stringify({ ...tx(), bundleId: "evil.app" }), d), { status: "rejected", reason: "bundle_mismatch" });
});

import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import type { TrialRecord } from "../../shared/billing/trials.ts";
import type { VerifiedEventArgs } from "../../shared/billing/lifecycle.ts";
import type { AppleVerifier } from "./apple-types.ts";
import { nextParked, PARKED_MAX_ATTEMPTS, type ParkedQuery } from "./parked-queue.ts";
import { appleAccountInUse, processAppleClientTransaction, processAppleNotification, reprocessParked, type BillingStore, type LedgerRow, type ParkedEvent, type StoredSubscription } from "./process-apple.ts";

const BUNDLE = "me.oneledger.app";
// Test "JWS" = JSON; anything else fails verification. Real signature checks: apple_jws_test.ts.
const one = async (jws: string) => jws.startsWith("{") ? { ok: true as const, payload: JSON.parse(jws) as unknown } : { ok: false as const, reason: "bad_signature" };
const verify: AppleVerifier = { notification: one, transaction: one, renewal: one };

type Opts = { subs?: Record<string, StoredSubscription>; intents?: Record<string, { userId: string; workspaceId: string }>; trials?: TrialRecord[]; refuse?: (a: VerifiedEventArgs, n: number) => string | { message: string; code: string } | null };
function fake(opts: Opts = {}) {
  const intents = opts.intents ?? { tok1: { userId: "u1", workspaceId: "w1" } };
  const seen = new Set<string>();
  const applied: VerifiedEventArgs[] = [];
  const ledger: LedgerRow[] = [];
  const audit: { action: string; detail: Record<string, unknown> }[] = [];
  const parked: (ParkedEvent & { id: number; status: string; attempts: number })[] = [];
  let calls = 0;
  const envs: string[] = [];
  const store: BillingStore = {
    applyVerified: async ({ intentId, args, environment }) => {
      calls++;
      envs.push(environment);
      const why = opts.refuse?.(args, calls);
      if (why) throw typeof why === "string" ? { message: why } : why;
      if (!intents[intentId]) throw { message: "unknown_purchase_intent" };
      if (seen.has(args.eventId)) return "duplicate";
      seen.add(args.eventId); applied.push(args);
      return "applied";
    },
    intentOwner: async (id) => intents[id] ?? null,
    subscription: async (ref) => opts.subs?.[ref] ?? null,
    hasLaterPaidPeriod: async (ref, id, start) => ledger.some((l) => l.originalTransactionId === ref && l.transactionId !== id && l.periodStart! > start
      && !ledger.some((r) => r.transactionId === l.transactionId && (r.kind === "refund" || r.kind === "revoke"))),
    trialHistory: async () => opts.trials ?? [],
    recordLedger: async (r) => { ledger.push(r); },
    audit: async (e) => { audit.push(e); },
    park: async (p) => { if (!parked.some((x) => x.eventId === p.eventId)) parked.push({ ...p, id: parked.length + 1, status: "open", attempts: 0 }); },
    openParked: async () => parked.filter((p) => p.status === "open"),
    resolveParked: async (id) => { parked.find((p) => p.id === id)!.status = "resolved"; },
    noteParkedAttempt: async (id) => { parked.find((p) => p.id === id)!.attempts++; },
  };
  return { store, applied, ledger, audit, parked, intents, envs };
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
  assertEquals(f.parked.map((p) => p.reason), ["no_account_token"], "the verified payload is kept, not discarded");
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
  assertEquals(await processAppleClientTransaction(JSON.stringify(tx({ appAccountToken: undefined })), d), { status: "skipped", detail: "no_account_token" });
  assertEquals(await processAppleClientTransaction(JSON.stringify(tx({ transactionId: "t7", appAccountToken: "nope" })), d), { status: "skipped", detail: "unknown_purchase_intent" });
  assertEquals(await processAppleClientTransaction("forged", d), { status: "rejected", reason: "signature:bad_signature" });
  assertEquals(await processAppleClientTransaction(JSON.stringify({ ...tx(), bundleId: "evil.app" }), d), { status: "rejected", reason: "bundle_mismatch" });
});

Deno.test("recovery: a parked paid transaction is re-applied once the cause is fixed, and never twice", async () => {
  const f = fake({ intents: {} }); // the intent does not exist yet
  assertEquals((await run(f, notif("SUBSCRIBED", "n1", tx()))).status, "skipped");
  assertEquals(f.parked.length, 1);
  assertEquals(await reprocessParked({ verify, store: f.store, expectedBundleId: BUNDLE }), { resolved: 0, stillOpen: 1 });
  f.intents.tok1 = { userId: "u1", workspaceId: "w1" }; // operator-side cause fixed (intent restored)
  assertEquals(await reprocessParked({ verify, store: f.store, expectedBundleId: BUNDLE }), { resolved: 1, stillOpen: 0 });
  assertEquals(f.applied.length, 1);
  assertEquals(await reprocessParked({ verify, store: f.store, expectedBundleId: BUNDLE }), { resolved: 0, stillOpen: 0 });
});

Deno.test("recovery: a parked payload is re-verified, so a tampered stored payload cannot be applied", async () => {
  const f = fake({ intents: {} });
  await run(f, notif("SUBSCRIBED", "n1", tx()));
  f.intents.tok1 = { userId: "u1", workspaceId: "w1" };
  f.parked[0].signedPayload = "forged";
  assertEquals(await reprocessParked({ verify, store: f.store, expectedBundleId: BUNDLE }), { resolved: 0, stillOpen: 1 });
  assertEquals(f.applied.length, 0);
});

Deno.test("recovery: a duplicate subscription for a Space is parked for an operator, not dropped or double-granted", async () => {
  const f = fake({ refuse: () => 'duplicate key value violates unique constraint "one_current_subscription_per_space"' });
  assertEquals((await run(f, notif("SUBSCRIBED", "n1", tx()))).status, "skipped");
  assertEquals([f.parked.length, f.applied.length], [1, 0]);
});

Deno.test("adversarial: a transient revocation-service failure is retried, never treated as a bad signature", async () => {
  const flaky: AppleVerifier = { ...verify, notification: async () => ({ ok: false as const, reason: "verification:RETRYABLE_VERIFICATION_FAILURE", retryable: true }) };
  await assertRejects(() => processAppleNotification(notif("SUBSCRIBED", "n1", tx()), { verify: flaky, store: fake().store, expectedBundleId: BUNDLE }));
});

Deno.test("adversarial: a client cannot bind a purchase to another user's Space by naming their intent", async () => {
  const f = fake({ intents: { victim: { userId: "victim", workspaceId: "w-victim" } } });
  const d = { verify, store: f.store, expectedBundleId: BUNDLE, userId: "attacker" };
  assertEquals(await processAppleClientTransaction(JSON.stringify(tx({ appAccountToken: "victim" })), d), { status: "rejected", reason: "intent_belongs_to_another_user" });
  assertEquals(f.applied.length, 0);
});

Deno.test("adversarial: replays, reordered events and plan switching never produce a second entitlement or trial", async () => {
  const f = fake();
  const trial = tx({ offerType: 1, offerDiscountType: "FREE_TRIAL", expiresDate: Date.parse("2027-01-08T00:00:00Z") });
  await run(f, notif("SUBSCRIBED", "n1", trial));
  for (let i = 0; i < 3; i++) await run(f, notif("SUBSCRIBED", "n1", trial)); // replayed delivery
  await run(f, notif("DID_CHANGE_RENEWAL_PREF", "n2", tx({ productId: "me.oneledger.vip.yearly", expiresDate: Date.parse("2028-01-01T00:00:00Z") }), {}, "UPGRADE"));
  assertEquals(f.applied.map((a) => a.status), ["trialing", "active"]);
  assertEquals(f.applied.filter((a) => a.status === "trialing").length, 1, "only one trial was ever recorded");
  assertEquals(f.ledger.filter((l) => l.kind === "purchase").length, 1);
});

// --- Sandbox / production isolation ------------------------------------------------------

Deno.test("isolation: the signed environment is carried to the database boundary and the ledger", async () => {
  const f = fake();
  await run(f, notif("SUBSCRIBED", "e1", tx({ environment: "Sandbox" }), { environment: "Sandbox" }));
  await run(f, notif("SUBSCRIBED", "e2", tx({ transactionId: "t2", originalTransactionId: "o2" })));
  assertEquals(f.envs, ["sandbox", "production"]);
  assertEquals(f.ledger.map((l) => l.environment), ["sandbox", "production"]);
});

Deno.test("isolation: a sandbox event for a Space that is not a test Space is audited, refused and not parked", async () => {
  const f = fake({ refuse: () => "sandbox_space_not_allowed" });
  const r = await run(f, notif("SUBSCRIBED", "s1", tx({ environment: "Sandbox" }), { environment: "Sandbox" }));
  assertEquals(r, { status: "skipped", detail: "sandbox_space_not_allowed" });
  assertEquals(f.parked.length, 0);
  assertEquals(f.ledger.length, 0);
  assertEquals(f.audit[0].action, "skipped:sandbox_space_not_allowed");
  assert(!f.audit[0].detail.needs_review);
});

Deno.test("isolation: a sandbox event while the database sandbox switch is off is audited, refused and not parked", async () => {
  const f = fake({ refuse: () => "sandbox_disabled" });
  const r = await run(f, notif("SUBSCRIBED", "s2", tx({ environment: "Sandbox" }), { environment: "Sandbox" }));
  assertEquals(r, { status: "skipped", detail: "sandbox_disabled" });
  assertEquals(f.parked.length, 0);
  assertEquals(f.ledger.length, 0);
  assertEquals(f.audit[0].action, "skipped:sandbox_disabled");
  assert(!f.audit[0].detail.needs_review);
});

Deno.test("isolation: an environment mismatch (sandbox refund vs production subscription) is parked for review, never retried", async () => {
  const f = fake({ refuse: () => "environment_mismatch" });
  const r = await run(f, notif("REFUND", "s2", tx({ environment: "Sandbox" }), { environment: "Sandbox" }));
  assertEquals(r, { status: "skipped", detail: "environment_mismatch" });
  assertEquals(f.parked.length, 1);
  assertEquals(f.ledger.length, 0);
});

Deno.test("isolation: a parked sandbox payload is re-verified on reprocess, so turning sandbox off stops it being applied", async () => {
  const f = fake({ refuse: () => "environment_mismatch" });
  await run(f, notif("REFUND", "s3", tx({ environment: "Sandbox" }), { environment: "Sandbox" }));
  const prodOnly: AppleVerifier = { notification: async () => ({ ok: false, reason: "sandbox_not_allowed" }), transaction: one, renewal: one };
  const out = await reprocessParked({ verify: prodOnly, store: f.store, expectedBundleId: BUNDLE });
  assertEquals(out, { resolved: 0, stillOpen: 1 });
  assertEquals(f.applied.length, 0);
});

// --- What the StoreKit client needs -------------------------------------------------------

const sub = (o: Partial<StoredSubscription> = {}): StoredSubscription =>
  ({ userId: "u1", workspaceId: "w1", status: "active", periodEnd: "2099-01-01T00:00:00Z", intentId: "tok1", ...o });
const client = (f: ReturnType<typeof fake>, userId = "u1") => ({ verify, store: f.store, expectedBundleId: BUNDLE, userId });

Deno.test("client transaction: a refunded one is applied as a refund, never as a purchase", async () => {
  const f = fake();
  const r = await processAppleClientTransaction(JSON.stringify(tx({ revocationDate: Date.parse("2027-01-10T00:00:00Z") })), client(f));
  assertEquals([r.status, f.applied[0].status, f.applied[0].occurredAt], ["applied", "refunded", "2027-01-10T00:00:00.000Z"]);
});

Deno.test("client transaction: one replaced by an upgrade changes nothing", async () => {
  const f = fake();
  assertEquals(await processAppleClientTransaction(JSON.stringify(tx({ isUpgraded: true })), client(f)), { status: "skipped", detail: "upgraded_transaction" });
  assertEquals(f.applied.length, 0);
});

Deno.test("no account token: a subscription restarted in App Store settings follows the one on record", async () => {
  const bare = tx({ appAccountToken: undefined });
  const f = fake({ subs: { o1: sub({ status: "expired" }) } });
  assertEquals((await run(f, notif("SUBSCRIBED", "n1", bare, {}, "RESUBSCRIBE"))).status, "applied");
  assertEquals((await processAppleClientTransaction(JSON.stringify(bare), client(f))).status, "applied");
  assertEquals(await processAppleClientTransaction(JSON.stringify(bare), client(f, "u2")), { status: "rejected", reason: "intent_belongs_to_another_user" });
});

Deno.test("refund: refunding an earlier period keeps the later one that is paid for", async () => {
  const f = fake();
  const later = tx({ transactionId: "t2", purchaseDate: Date.parse("2027-02-01T00:00:00Z"), expiresDate: Date.parse("2027-03-01T00:00:00Z") });
  await run(f, notif("SUBSCRIBED", "n1", tx()));
  await run(f, notif("DID_RENEW", "n2", later));
  assertEquals(await run(f, notif("REFUND", "n3", tx())), { status: "skipped", detail: "refund_of_earlier_period" });
  assertEquals(f.applied.map((a) => a.status), ["active", "active"]);
  assertEquals(f.ledger.at(-1)!.kind, "refund", "the refund itself is still on the ledger");
  // Refunding the current period does end access.
  assertEquals((await run(f, notif("REFUND", "n4", later))).status, "applied");
  assertEquals(f.applied.at(-1)!.status, "refunded");
});

Deno.test("before purchase: an Apple Account paying for another Space or user is stopped; anything else is not", async () => {
  const ask = (subs: Record<string, StoredSubscription>, jws = JSON.stringify(tx())) =>
    appleAccountInUse(jws, { ...client(fake({ subs })), workspaceId: "w1" });
  assertEquals(await ask({}), false);
  assertEquals(await ask({ o1: sub() }), false, "the same Space: a plan change");
  assertEquals(await ask({ o1: sub({ workspaceId: "w2" }) }), true);
  assertEquals(await ask({ o1: sub({ userId: "u2" }) }), true);
  assertEquals(await ask({ o1: sub({ userId: "u2", status: "past_due", periodEnd: "2020-01-01T00:00:00Z" }) }), true, "Apple is still retrying the payment");
  assertEquals(await ask({ o1: sub({ userId: "u2", status: "expired" }) }), false);
  assertEquals(await ask({ o1: sub({ userId: "u2", periodEnd: "2020-01-01T00:00:00Z" }) }), false, "ended but not swept yet");
  assertEquals(await ask({ o1: sub({ userId: "u2" }) }, "forged"), false);
});

// --- A purchase that arrives without OneLedger's token (audit 012) --------------------------

Deno.test("no account token: the purchase is kept, grants nothing, and restoring it gives a settled answer", async () => {
  const f = fake();
  const bare = tx({ appAccountToken: undefined });
  assertEquals(await run(f, notif("SUBSCRIBED", "n1", bare)), { status: "skipped", detail: "no_account_token" });
  // "skipped" on a 200 is what the app shows as "recorded, contact support" on Restore.
  assertEquals(await processAppleClientTransaction(JSON.stringify(bare), client(f)), { status: "skipped", detail: "no_account_token" });
  assertEquals([f.applied.length, f.ledger.length, f.parked.length], [0, 0, 2]);
});

Deno.test("no account token: retrying it every 10 minutes does not grow the append-only audit log", async () => {
  const f = fake();
  await run(f, notif("SUBSCRIBED", "n1", tx({ appAccountToken: undefined })));
  const rows = f.audit.length;
  for (let i = 0; i < 5; i++) assertEquals(await reprocessParked({ verify, store: f.store, expectedBundleId: BUNDLE }), { resolved: 0, stillOpen: 1 });
  assertEquals([f.audit.length, f.parked.length, f.parked[0].attempts, f.applied.length], [rows, 1, 5, 0]);
});

Deno.test("an outage while retrying does not use up a parked payload's tries", async () => {
  const f = fake({ intents: {} });
  await run(f, notif("SUBSCRIBED", "n1", tx()));
  const down = () => Promise.reject(new Error("apple unreachable"));
  for (let i = 0; i < 3; i++) assertEquals(await reprocessParked({ verify: down as unknown as typeof verify, store: f.store, expectedBundleId: BUNDLE }), { resolved: 0, stillOpen: 1 });
  assertEquals(f.parked[0].attempts, 0);
});

Deno.test("recovery: a parked payload that is applied in the end does write its audit row", async () => {
  const f = fake({ intents: {} });
  await run(f, notif("SUBSCRIBED", "n1", tx()));
  f.intents.tok1 = { userId: "u1", workspaceId: "w1" };
  await reprocessParked({ verify, store: f.store, expectedBundleId: BUNDLE });
  assertEquals(f.audit.map((a) => a.action), ["skipped:unknown_purchase_intent", "event:purchase"]);
});

Deno.test("account token that is not ours: a non-uuid token is kept for review, not failed back to Apple", async () => {
  const f = fake({ refuse: () => ({ message: 'invalid input syntax for type uuid: "someone-else"', code: "22P02" }) });
  assertEquals(await run(f, notif("SUBSCRIBED", "n1", tx({ appAccountToken: "someone-else" }))), { status: "skipped", detail: "unknown_purchase_intent" });
  assertEquals([f.parked.length, f.applied.length], [1, 0]);
});

Deno.test("parked queue: least-tried first, and a hopeless payload stops being tried", () => {
  const calls: unknown[][] = [];
  const q: ParkedQuery = {
    eq: (...a) => { calls.push(["eq", ...a]); return q; }, lt: (...a) => { calls.push(["lt", ...a]); return q; },
    order: (...a) => { calls.push(["order", ...a]); return q; },
    limit: (...a) => { calls.push(["limit", ...a]); return Promise.resolve({ data: [], error: null }); },
  };
  nextParked(q, 25);
  assertEquals(calls, [["eq", "status", "open"], ["lt", "attempts", PARKED_MAX_ATTEMPTS], ["order", "attempts", { ascending: true }],
    ["order", "id", { ascending: true }], ["limit", 25]]);
});

// --- Volume and family purchases (audit OL-IOS-R2-007) --------------------------------------

const UNSUPPORTED = [
  ["shared_purchase_not_supported", { inAppOwnershipType: "FAMILY_SHARED" }],
  ["shared_purchase_not_supported", { inAppOwnershipType: "ASSIGNED" }],
  ["shared_purchase_not_supported", { inAppOwnershipType: "SOMETHING_NEW" }],
  ["multi_seat_not_supported", { inAppOwnershipType: "PURCHASED", quantity: 5 }],
  ["multi_seat_not_supported", { inAppOwnershipType: "PURCHASED", quantity: 1, multiSeatInfo: { invitationManagement: "APPLE" } }],
] as const;

Deno.test("volume and family purchases: refused on every path, nothing granted, kept for review", async () => {
  for (const [detail, extra] of UNSUPPORTED) {
    const f = fake();
    assertEquals(await run(f, notif("SUBSCRIBED", "n1", tx(extra))), { status: "skipped", detail });
    assertEquals(await run(f, notif("DID_RENEW", "n2", tx(extra))), { status: "skipped", detail });
    assertEquals(await run(f, notif("DID_CHANGE_RENEWAL_STATUS", "n3", tx(extra), {}, "AUTO_RENEW_ENABLED")), { status: "skipped", detail });
    assertEquals(await processAppleClientTransaction(JSON.stringify(tx(extra)), client(f)), { status: "skipped", detail });
    assertEquals([f.applied.length, f.ledger.length, f.parked.length], [0, 0, 4]);
  }
});

Deno.test("volume and family purchases: a normal single purchase is untouched, with or without the new fields", async () => {
  for (const extra of [{}, { inAppOwnershipType: "PURCHASED" }, { inAppOwnershipType: "PURCHASED", quantity: 1 }]) {
    assertEquals((await run(fake(), notif("SUBSCRIBED", "n1", tx(extra)))).status, "applied");
  }
});

Deno.test("volume and family purchases: an end counts only for a subscription we hold, never through somebody else's purchase", async () => {
  // Nothing on record: a refund must not reach the database, where it would drop the Space to Free.
  const none = fake();
  assertEquals(await run(none, notif("REFUND", "n1", tx({ quantity: 5 }))), { status: "skipped", detail: "multi_seat_not_supported" });
  assertEquals([none.applied.length, none.parked.length], [0, 0]);
  const held = fake({ subs: { o1: sub() } });
  assertEquals((await run(held, notif("REFUND", "n2", tx({ quantity: 5 })))).status, "applied");
  // A family member or seat holder losing access does not end the buyer's own plan.
  for (const inAppOwnershipType of ["FAMILY_SHARED", "ASSIGNED"]) {
    assertEquals(await run(held, notif("REVOKE", `n3${inAppOwnershipType}`, tx({ inAppOwnershipType }))), { status: "skipped", detail: "shared_purchase_not_supported" });
  }
  assertEquals(held.applied.map((a) => a.status), ["refunded"]);
});

Deno.test("volume and family purchases: Apple's new seat notifications are acknowledged and change nothing", async () => {
  const f = fake({ subs: { o1: sub() } });
  assertEquals((await run(f, notif("UNCLAIM_SEATS", "n1", null))).status, "skipped");
  assertEquals((await run(f, notif("DID_CHANGE_RENEWAL_PREF", "n2", tx(), {}, "INCREASE_QUANTITY"))).status, "skipped");
  assertEquals((await run(f, notif("DID_CHANGE_RENEWAL_PREF", "n3", tx(), {}, "DECREASE_QUANTITY"))).status, "skipped");
  assertEquals((await run(f, notif("REFUND", "n4", tx({ quantity: 5 }), {}, "SEATS"))).status, "skipped");
  assertEquals(f.applied.length, 0);
});

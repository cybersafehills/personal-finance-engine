// Applies one Apple-signed payload through the existing database boundary
// (apply_verified_subscription_event, migration 20270211000100). Every side
// effect goes through `BillingStore`, so the pipeline is testable without a
// database and the Postgres implementation is a thin adapter.
//
// What the database already guarantees (and this file does not repeat):
// idempotency per event id, ordering by provider time, one current subscription
// per Space, owner-only purchases, one trial per customer, and tier mapping.
import { normalizeAppleNotification, unsupportedPurchase, type AppleNotification, type AppleRenewal, type AppleTransaction } from "../../shared/billing/apple.ts";
import { toVerifiedEvent, type BillingEvent, type VerifiedEventArgs, type VerifiedStatus } from "../../shared/billing/lifecycle.ts";
import { productByKey } from "../../shared/billing/products.ts";
import { auditAppleTrial, planHasTrial, type TrialRecord } from "../../shared/billing/trials.ts";
import type { AppleVerifier, JwsResult } from "./apple-types.ts";
import { applyApplePackNotification, isApplePack, type CreditPurchaseStore } from "../credits/purchases.ts";

export type LedgerRow = {
  provider: "apple"; transactionId: string; originalTransactionId: string; productKey: string;
  kind: string; environment: string; periodStart: string | null; periodEnd: string | null;
};
export type AuditEntry = { originalTransactionId: string | null; action: string; detail: Record<string, unknown> };

/** A database error carrying the raise-exception text, e.g. "trial_already_used". */
export type StoreError = { message: string; code?: string };

export interface BillingStore {
  /** Calls apply_verified_subscription_event. Throws StoreError on a database refusal. */
  applyVerified(a: { intentId: string; args: VerifiedEventArgs; environment: "production" | "sandbox" }): Promise<"applied" | "duplicate" | "stale">;
  intentOwner(intentId: string): Promise<{ userId: string; workspaceId: string } | null>;
  /** The stored subscription for an Apple original transaction, with one of its owner's intents. */
  subscription(originalTransactionId: string): Promise<StoredSubscription | null>;
  /** True when a later, unrefunded paid period than `periodStart` is in the ledger for this subscription. */
  hasLaterPaidPeriod(originalTransactionId: string, transactionId: string, periodStart: string): Promise<boolean>;
  trialHistory(userId: string, workspaceId: string | null): Promise<TrialRecord[]>;
  recordLedger(row: LedgerRow): Promise<void>;
  audit(entry: AuditEntry): Promise<void>;
  /** Keeps a verified-but-unapplied payload so a valid paid transaction is never discarded. */
  park(p: ParkedEvent): Promise<void>;
  /** Open payloads that are still worth trying, least-tried first, so old ones never block new ones. */
  openParked(limit: number): Promise<(ParkedEvent & { id: number })[]>;
  resolveParked(id: number, resolution: "applied" | "stale" | "duplicate"): Promise<void>;
  noteParkedAttempt(id: number, reason: string): Promise<void>;
}
export type StoredSubscription = { userId: string; workspaceId: string; status: VerifiedStatus; periodEnd: string | null; intentId: string | null };
export type ParkedEvent = { provider: "apple"; eventId: string; originalTransactionId: string | null; reason: string; kind: "notification" | "client_transaction"; signedPayload: string };

export type ProcessResult =
  | { status: "applied" | "duplicate" | "stale" | "skipped"; detail: string }
  | { status: "rejected"; reason: string };

type SignedData = { environment?: string; bundleId?: string; signedTransactionInfo?: string; signedRenewalInfo?: string };

/** Database refusals that mean "this event cannot be applied, and retrying will not help". */
const PERMANENT = new Set([
  "unknown_purchase_intent", "subscription_ownership_conflict", "owner_required",
  "purchase_intent_expired_or_mismatched", "unknown_product", "invalid_event", "missing_period",
  "sandbox_space_not_allowed", "sandbox_disabled", "environment_mismatch",
]);

/** Postgres invalid_text_representation, e.g. an account token that is not a uuid. */
const INVALID_TEXT = "22P02";

/** A verification that failed for a transient reason (e.g. revocation service unreachable) must be retried, not rejected. */
function checked<T>(r: JwsResult<unknown>, label: string): { ok: true; payload: T } | { ok: false; result: ProcessResult } {
  if (r.ok) return { ok: true, payload: r.payload as T };
  if (r.retryable) throw new Error(`verification temporarily unavailable: ${r.reason}`);
  return { ok: false, result: { status: "rejected", reason: `${label}:${r.reason}` } };
}

export async function processAppleNotification(
  signedPayload: string, d: {
    verify: AppleVerifier; store: BillingStore; expectedBundleId: string;
    /** Credit packs (consumables, migration 20270325000200): their refunds go to the credits ledger. */
    credits?: CreditPurchaseStore;
    /** False while subscriptions are off (BILLING_APPLE_ENABLED): other notifications are acknowledged and ignored. */
    subscriptionsOn?: boolean;
  },
): Promise<ProcessResult> {
  const outer = checked<AppleNotification & { data?: SignedData }>(await d.verify.notification(signedPayload), "signature");
  if (!outer.ok) return outer.result;
  const n = outer.payload;
  if (n.data?.bundleId !== d.expectedBundleId) return { status: "rejected", reason: "bundle_mismatch" };

  let tx: AppleTransaction | null = null;
  let renewal: AppleRenewal | null = null;
  if (n.data?.signedTransactionInfo) {
    const t = checked<AppleTransaction>(await d.verify.transaction(n.data.signedTransactionInfo), "transaction");
    if (!t.ok) return t.result;
    tx = t.payload;
  }
  // A credit pack is not a subscription: normalizeAppleNotification would call it an unknown product
  // and the refund would be lost. Packs are recognised by the catalogue (active or not).
  if (d.credits && tx && await isApplePack(tx.productId, d.credits)) {
    if (n.data?.environment && tx.environment && n.data.environment !== tx.environment) return { status: "rejected", reason: "environment_mismatch" };
    const r = await applyApplePackNotification(n, tx, d.credits);
    if (r.status === "rejected") return r;
    if (r.status === "refused") return { status: "skipped", detail: `credit_pack:${r.reason}` };
    return { status: r.status === "skipped" ? "skipped" : r.status === "duplicate" ? "duplicate" : "applied", detail: `credit_pack:${r.detail}` };
  }
  if (d.subscriptionsOn === false) return { status: "skipped", detail: "subscriptions_off" };
  if (n.data?.signedRenewalInfo) {
    const r = checked<AppleRenewal>(await d.verify.renewal(n.data.signedRenewalInfo), "renewal");
    if (!r.ok) return r.result;
    renewal = r.payload;
  }
  return applyNormalized(normalizeAppleNotification(n, tx, renewal), tx, d.store, { kind: "notification", signedPayload });
}

/**
 * A StoreKit 2 signed transaction submitted by the app (purchase or restore).
 * The Apple signature is verified here. A payment that belongs to another
 * OneLedger user is refused; one nobody can be matched to is kept for review.
 * Idempotent.
 */
export async function processAppleClientTransaction(
  signedTransaction: string, d: { verify: AppleVerifier; store: BillingStore; expectedBundleId: string; userId: string },
): Promise<ProcessResult> {
  const t = checked<AppleTransaction & { bundleId?: string; signedDate?: number }>(await d.verify.transaction(signedTransaction), "signature");
  if (!t.ok) return t.result;
  const tx = t.payload;
  if (tx.bundleId !== d.expectedBundleId) return { status: "rejected", reason: "bundle_mismatch" };
  // An upgrade replaced this transaction; the one that replaced it carries the state.
  if (tx.isUpgraded) return { status: "skipped", detail: "upgraded_transaction" };

  // Who this payment belongs to: the intent it names, or (bought from App Store settings,
  // where no token is attached) the subscription already on record.
  const owner = (tx.appAccountToken ? await d.store.intentOwner(tx.appAccountToken) : null)
    ?? await d.store.subscription(tx.originalTransactionId);
  if (owner && owner.userId !== d.userId) return { status: "rejected", reason: "intent_belongs_to_another_user" };

  // A refunded or revoked transaction is never a purchase.
  const revoked = typeof tx.revocationDate === "number";
  const norm = normalizeAppleNotification(
    { notificationType: revoked ? "REFUND" : "SUBSCRIBED", notificationUUID: `client:${revoked ? "revoked:" : ""}${tx.transactionId}`,
      signedDate: tx.revocationDate ?? tx.purchaseDate ?? tx.signedDate ?? Date.now(), data: { environment: tx.environment } },
    tx, null);
  return applyNormalized(norm, tx, d.store, { kind: "client_transaction", signedPayload: signedTransaction });
}

const CURRENT: readonly VerifiedStatus[] = ["trialing", "active", "cancelled", "past_due"];

/**
 * Asked before a purchase: would this Apple Account's existing subscription end up charged for a
 * Space it does not belong to? One Apple Account holds one subscription in the group, so buying
 * for a second Space would silently change the first one. `signedTransaction` is the app's latest
 * StoreKit transaction; an unreadable one blocks nothing (the database still guards ownership).
 */
export async function appleAccountInUse(
  signedTransaction: string, d: { verify: AppleVerifier; store: BillingStore; expectedBundleId: string; userId: string; workspaceId: string },
): Promise<boolean> {
  const t = await d.verify.transaction(signedTransaction);
  if (!t.ok) return false;
  const tx = t.payload as AppleTransaction & { bundleId?: string };
  if (tx.bundleId !== d.expectedBundleId || !tx.originalTransactionId) return false;
  const sub = await d.store.subscription(tx.originalTransactionId);
  if (!sub || (sub.userId === d.userId && sub.workspaceId === d.workspaceId)) return false;
  return CURRENT.includes(sub.status) && (sub.status === "past_due" || (sub.periodEnd !== null && Date.parse(sub.periodEnd) > Date.now()));
}

/** Events that only ever take access away. */
const ENDS: ReadonlySet<BillingEvent["kind"]> = new Set(["grace_expired", "expired", "refund", "revoke"]);

async function applyNormalized(
  norm: ReturnType<typeof normalizeAppleNotification>, tx: AppleTransaction | null, store: BillingStore,
  raw: { kind: ParkedEvent["kind"]; signedPayload: string },
): Promise<ProcessResult> {
  if (!norm.ok) return { status: "skipped", detail: norm.reason };
  const event = norm.event;
  const orig = event.originalTransactionId;
  // A skip that needs review parks the VERIFIED payload, so a valid paid transaction
  // is never silently discarded and can be re-applied once the cause is fixed.
  const skip = async (detail: string, extra: Record<string, unknown> = {}): Promise<ProcessResult> => {
    await store.audit({ originalTransactionId: orig, action: `skipped:${detail}`, detail: { event_id: event.eventId, kind: event.kind, ...extra } });
    if (extra.needs_review) await store.park({ provider: "apple", eventId: event.eventId, originalTransactionId: orig, reason: detail, ...raw });
    return { status: "skipped", detail };
  };

  // Family Sharing, organization seats and several seats are refused: nothing is granted, and a
  // payment is kept for a person to sort out. An end (refund, revoke, expiry) still counts for a
  // subscription we hold, but never one that reaches us through somebody else's purchase.
  const unsupported = tx && event.kind !== "renewal_pref_changed" ? unsupportedPurchase(tx) : null;
  if (unsupported) {
    const ends = ENDS.has(event.kind);
    if (!ends) return skip(unsupported, { needs_review: true });
    if (unsupported === "shared_purchase_not_supported" || !(await store.subscription(orig))) return skip(unsupported);
  }

  // No token: a subscription restarted from App Store settings. Use the one already on record.
  const intentId = norm.appAccountToken ?? (await store.subscription(orig))?.intentId ?? null;
  if (!intentId) return skip("no_account_token", { needs_review: true });

  // A refund of an earlier period must not end a later one that is paid for.
  if ((event.kind === "refund" || event.kind === "revoke") && tx && event.periodStart
    && await store.hasLaterPaidPeriod(orig, tx.transactionId, event.periodStart)) {
    await store.recordLedger(ledgerRow(event, tx));
    return skip("refund_of_earlier_period");
  }
  const translation = toVerifiedEvent(event);
  if (!translation.apply) return skip(translation.reason);

  // Apple's trial is authoritative. Flag (never block) a conflict with OneLedger's own history.
  let flagged: string | null = null;
  const plan = productByKey(event.productKey)!.plan;
  if (event.isTrial && planHasTrial(plan)) {
    const owner = await store.intentOwner(intentId);
    if (owner) {
      flagged = auditAppleTrial(await store.trialHistory(owner.userId, owner.workspaceId),
        { userId: owner.userId, workspaceId: owner.workspaceId, originalTransactionId: orig });
    }
  }

  let args = translation.args;
  let outcome: "applied" | "duplicate" | "stale";
  try {
    outcome = await store.applyVerified({ intentId, args, environment: event.environment });
  } catch (e) {
    const msg = (e as StoreError).message ?? "";
    if (args.status === "trialing" && (msg === "trial_already_used" || msg === "business_trial_not_allowed")) {
      // Apple already granted the trial. Honour it as paid access for its period instead of
      // leaving a customer who holds a valid Apple subscription with no entitlement.
      args = { ...args, status: "active" };
      flagged = flagged ?? "user_already_trialed";
      outcome = await store.applyVerified({ intentId, args, environment: event.environment });
    } else if (/one_current_subscription_per_space|duplicate key/.test(msg + (e as StoreError).code)) {
      return skip("duplicate_subscription_for_space", { needs_review: true });
    } else if (msg === "sandbox_space_not_allowed" || msg === "sandbox_disabled") {
      // A sandbox event for a real customer's Space, or while the database sandbox switch is off:
      // refused and audited. Parking would keep a test payload that must never be applied, so it is
      // deliberately not parked or flagged.
      return skip(msg, { environment: event.environment });
    } else if ((e as StoreError).code === INVALID_TEXT) {
      // The token is not one OneLedger made (it is not a uuid), so no purchase intent can match it. A retry
      // would fail the same way: keep the payload for a person instead of asking Apple to send it again.
      return skip("unknown_purchase_intent", { needs_review: true, environment: event.environment });
    } else if (PERMANENT.has(msg)) {
      return skip(msg, { needs_review: true, environment: event.environment });
    } else {
      throw e; // transient or provider disabled: let Apple retry
    }
  }

  if (outcome === "applied") {
    if (tx && ["purchase", "renewal", "refund", "revoke", "product_changed"].includes(event.kind)) await store.recordLedger(ledgerRow(event, tx));
    await store.audit({ originalTransactionId: orig, action: `event:${event.kind}`,
      detail: { event_id: event.eventId, status: args.status, ...(flagged ? { trial_conflict: flagged, needs_review: true } : {}) } });
  }
  return { status: outcome, detail: event.kind };
}

const ledgerRow = (event: BillingEvent, tx: AppleTransaction): LedgerRow => ({
  provider: "apple", transactionId: tx.transactionId, originalTransactionId: tx.originalTransactionId, productKey: event.productKey,
  kind: event.kind, environment: event.environment, periodStart: event.periodStart, periodEnd: event.periodEnd,
});

/**
 * Re-applies parked payloads, e.g. after an operator fixed the cause. It re-verifies each
 * payload (a stored payload is not trusted), uses the same pipeline and never edits state
 * directly. Payloads that still cannot be applied stay parked with their attempt noted; the audit
 * log (append-only) already holds the reason they were parked, so it is not written again each run.
 */
export async function reprocessParked(d: { verify: AppleVerifier; store: BillingStore; expectedBundleId: string; limit?: number }): Promise<{ resolved: number; stillOpen: number }> {
  let resolved = 0, stillOpen = 0;
  for (const p of await d.store.openParked(d.limit ?? 25)) {
    let r: ProcessResult;
    const store: BillingStore = {
      ...d.store,
      audit: async (e) => { if (e.action !== `skipped:${p.reason}`) await d.store.audit(e); },
      park: async () => {}, // it is parked already
    };
    try {
      if (p.kind === "notification") r = await processAppleNotification(p.signedPayload, { ...d, store });
      else {
        const owner = await ownerOfClientPayload(p.signedPayload, d);
        r = owner ? await processAppleClientTransaction(p.signedPayload, { ...d, store, userId: owner }) : { status: "rejected", reason: "owner_unknown" };
      }
    } catch (e) {
      // An outage (Apple or the database unreachable) is not a try: it must not use up the
      // payload's automatic tries, or a paid purchase would stop being retried after a long one.
      console.error("billing: parked payload could not be tried", p.id, (e as Error).message.slice(0, 200));
      stillOpen++; continue;
    }
    if (r.status === "applied" || r.status === "duplicate" || r.status === "stale") { await d.store.resolveParked(p.id, r.status); resolved++; }
    else { await d.store.noteParkedAttempt(p.id, r.status === "rejected" ? r.reason : r.detail); stillOpen++; }
  }
  return { resolved, stillOpen };
}

async function ownerOfClientPayload(jws: string, d: { verify: AppleVerifier; store: BillingStore }): Promise<string | null> {
  const t = await d.verify.transaction(jws);
  if (!t.ok) return null;
  const tx = t.payload as AppleTransaction;
  const owner = (tx.appAccountToken ? await d.store.intentOwner(tx.appAccountToken) : null) ?? await d.store.subscription(tx.originalTransactionId);
  return owner?.userId ?? null;
}

export type { BillingEvent };

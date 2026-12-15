// Applies one Apple-signed payload through the existing database boundary
// (apply_verified_subscription_event, migration 20270211000100). Every side
// effect goes through `BillingStore`, so the pipeline is testable without a
// database and the Postgres implementation is a thin adapter.
//
// What the database already guarantees (and this file does not repeat):
// idempotency per event id, ordering by provider time, one current subscription
// per Space, owner-only purchases, one trial per customer, and tier mapping.
import { normalizeAppleNotification, type AppleNotification, type AppleRenewal, type AppleTransaction } from "../../shared/billing/apple.ts";
import { toVerifiedEvent, type BillingEvent, type VerifiedEventArgs } from "../../shared/billing/lifecycle.ts";
import { productByKey } from "../../shared/billing/products.ts";
import { auditAppleTrial, planHasTrial, type TrialRecord } from "../../shared/billing/trials.ts";
import type { AppleVerifier, JwsResult } from "./apple-types.ts";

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
  trialHistory(userId: string, workspaceId: string | null): Promise<TrialRecord[]>;
  recordLedger(row: LedgerRow): Promise<void>;
  audit(entry: AuditEntry): Promise<void>;
  /** Keeps a verified-but-unapplied payload so a valid paid transaction is never discarded. */
  park(p: ParkedEvent): Promise<void>;
  openParked(limit: number): Promise<(ParkedEvent & { id: number })[]>;
  resolveParked(id: number, resolution: "applied" | "stale" | "duplicate"): Promise<void>;
  noteParkedAttempt(id: number, reason: string): Promise<void>;
}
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

/** A verification that failed for a transient reason (e.g. revocation service unreachable) must be retried, not rejected. */
function checked<T>(r: JwsResult<unknown>, label: string): { ok: true; payload: T } | { ok: false; result: ProcessResult } {
  if (r.ok) return { ok: true, payload: r.payload as T };
  if (r.retryable) throw new Error(`verification temporarily unavailable: ${r.reason}`);
  return { ok: false, result: { status: "rejected", reason: `${label}:${r.reason}` } };
}

export async function processAppleNotification(
  signedPayload: string, d: { verify: AppleVerifier; store: BillingStore; expectedBundleId: string },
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
  if (n.data?.signedRenewalInfo) {
    const r = checked<AppleRenewal>(await d.verify.renewal(n.data.signedRenewalInfo), "renewal");
    if (!r.ok) return r.result;
    renewal = r.payload;
  }
  return applyNormalized(normalizeAppleNotification(n, tx, renewal), tx, d.store, { kind: "notification", signedPayload });
}

/**
 * A StoreKit 2 signed transaction submitted by the app (purchase or restore).
 * The Apple signature is verified here; the transaction's appAccountToken must
 * be an intent the signed-in user created. Idempotent.
 */
export async function processAppleClientTransaction(
  signedTransaction: string, d: { verify: AppleVerifier; store: BillingStore; expectedBundleId: string; userId: string },
): Promise<ProcessResult> {
  const t = checked<AppleTransaction & { bundleId?: string; signedDate?: number }>(await d.verify.transaction(signedTransaction), "signature");
  if (!t.ok) return t.result;
  const tx = t.payload;
  if (tx.bundleId !== d.expectedBundleId) return { status: "rejected", reason: "bundle_mismatch" };
  if (!tx.appAccountToken) return { status: "rejected", reason: "missing_account_token" };
  const owner = await d.store.intentOwner(tx.appAccountToken);
  if (!owner) return { status: "rejected", reason: "unknown_purchase_intent" };
  if (owner.userId !== d.userId) return { status: "rejected", reason: "intent_belongs_to_another_user" };

  const norm = normalizeAppleNotification(
    { notificationType: "SUBSCRIBED", notificationUUID: `client:${tx.transactionId}`,
      signedDate: tx.purchaseDate ?? tx.signedDate ?? Date.now(), data: { environment: tx.environment } },
    tx, null);
  return applyNormalized(norm, tx, d.store, { kind: "client_transaction", signedPayload: signedTransaction });
}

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

  if (!norm.appAccountToken) return skip("no_account_token", { needs_review: true });
  const translation = toVerifiedEvent(event);
  if (!translation.apply) return skip(translation.reason);

  // Apple's trial is authoritative. Flag (never block) a conflict with OneLedger's own history.
  let flagged: string | null = null;
  const plan = productByKey(event.productKey)!.plan;
  if (event.isTrial && planHasTrial(plan)) {
    const owner = await store.intentOwner(norm.appAccountToken);
    if (owner) {
      flagged = auditAppleTrial(await store.trialHistory(owner.userId, owner.workspaceId),
        { userId: owner.userId, workspaceId: owner.workspaceId, originalTransactionId: orig });
    }
  }

  let args = translation.args;
  let outcome: "applied" | "duplicate" | "stale";
  try {
    outcome = await store.applyVerified({ intentId: norm.appAccountToken, args, environment: event.environment });
  } catch (e) {
    const msg = (e as StoreError).message ?? "";
    if (args.status === "trialing" && (msg === "trial_already_used" || msg === "business_trial_not_allowed")) {
      // Apple already granted the trial. Honour it as paid access for its period instead of
      // leaving a customer who holds a valid Apple subscription with no entitlement.
      args = { ...args, status: "active" };
      flagged = flagged ?? "user_already_trialed";
      outcome = await store.applyVerified({ intentId: norm.appAccountToken, args, environment: event.environment });
    } else if (/one_current_subscription_per_space|duplicate key/.test(msg + (e as StoreError).code)) {
      return skip("duplicate_subscription_for_space", { needs_review: true });
    } else if (msg === "sandbox_space_not_allowed" || msg === "sandbox_disabled") {
      // A sandbox event for a real customer's Space, or while the database sandbox switch is off:
      // refused and audited. Parking would keep a test payload that must never be applied, so it is
      // deliberately not parked or flagged.
      return skip(msg, { environment: event.environment });
    } else if (PERMANENT.has(msg)) {
      return skip(msg, { needs_review: true, environment: event.environment });
    } else {
      throw e; // transient or provider disabled: let Apple retry
    }
  }

  if (outcome === "applied") {
    if (tx && ["purchase", "renewal", "refund", "revoke", "product_changed"].includes(event.kind)) {
      await store.recordLedger({ provider: "apple", transactionId: tx.transactionId, originalTransactionId: tx.originalTransactionId,
        productKey: event.productKey, kind: event.kind, environment: event.environment, periodStart: event.periodStart, periodEnd: event.periodEnd });
    }
    await store.audit({ originalTransactionId: orig, action: `event:${event.kind}`,
      detail: { event_id: event.eventId, status: args.status, ...(flagged ? { trial_conflict: flagged, needs_review: true } : {}) } });
  }
  return { status: outcome, detail: event.kind };
}

/**
 * Re-applies parked payloads, e.g. after an operator fixed the cause. It re-verifies each
 * payload (a stored payload is not trusted), uses the same pipeline and never edits state
 * directly. Payloads that still cannot be applied stay parked with their attempt noted.
 */
export async function reprocessParked(d: { verify: AppleVerifier; store: BillingStore; expectedBundleId: string; limit?: number }): Promise<{ resolved: number; stillOpen: number }> {
  let resolved = 0, stillOpen = 0;
  for (const p of await d.store.openParked(d.limit ?? 25)) {
    let r: ProcessResult;
    try {
      if (p.kind === "notification") r = await processAppleNotification(p.signedPayload, d);
      else {
        const owner = await ownerOfClientPayload(p.signedPayload, d);
        r = owner ? await processAppleClientTransaction(p.signedPayload, { ...d, userId: owner }) : { status: "rejected", reason: "owner_unknown" };
      }
    } catch (e) {
      await d.store.noteParkedAttempt(p.id, `error:${(e as Error).message}`.slice(0, 200));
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
  const token = (t.payload as AppleTransaction).appAccountToken;
  return token ? (await d.store.intentOwner(token))?.userId ?? null : null;
}

export type { BillingEvent };

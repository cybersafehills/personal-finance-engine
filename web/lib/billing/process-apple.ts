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
import type { JwsResult } from "./apple-jws.ts";

export type LedgerRow = {
  provider: "apple"; transactionId: string; originalTransactionId: string; productKey: string;
  kind: string; environment: string; periodStart: string | null; periodEnd: string | null;
};
export type AuditEntry = { originalTransactionId: string | null; action: string; detail: Record<string, unknown> };

/** A database error carrying the raise-exception text, e.g. "trial_already_used". */
export type StoreError = { message: string; code?: string };

export interface BillingStore {
  /** Calls apply_verified_subscription_event. Throws StoreError on a database refusal. */
  applyVerified(a: { intentId: string; args: VerifiedEventArgs }): Promise<"applied" | "duplicate" | "stale">;
  intentOwner(intentId: string): Promise<{ userId: string; workspaceId: string } | null>;
  trialHistory(userId: string, workspaceId: string | null): Promise<TrialRecord[]>;
  recordLedger(row: LedgerRow): Promise<void>;
  audit(entry: AuditEntry): Promise<void>;
}

export type ProcessResult =
  | { status: "applied" | "duplicate" | "stale" | "skipped"; detail: string }
  | { status: "rejected"; reason: string };

export type Verifier = <T>(jws: string) => Promise<JwsResult<T>>;
type SignedData = { environment?: string; bundleId?: string; signedTransactionInfo?: string; signedRenewalInfo?: string };

/** Database refusals that mean "this event cannot be applied, and retrying will not help". */
const PERMANENT = new Set([
  "unknown_purchase_intent", "subscription_ownership_conflict", "owner_required",
  "purchase_intent_expired_or_mismatched", "unknown_product", "invalid_event", "missing_period",
]);

export async function processAppleNotification(
  signedPayload: string, d: { verify: Verifier; store: BillingStore; expectedBundleId: string },
): Promise<ProcessResult> {
  const outer = await d.verify<AppleNotification & { data?: SignedData }>(signedPayload);
  if (!outer.ok) return { status: "rejected", reason: `signature:${outer.reason}` };
  const n = outer.payload;
  if (n.data?.bundleId !== d.expectedBundleId) return { status: "rejected", reason: "bundle_mismatch" };

  let tx: AppleTransaction | null = null;
  let renewal: AppleRenewal | null = null;
  if (n.data?.signedTransactionInfo) {
    const t = await d.verify<AppleTransaction>(n.data.signedTransactionInfo);
    if (!t.ok) return { status: "rejected", reason: `transaction:${t.reason}` };
    tx = t.payload;
  }
  if (n.data?.signedRenewalInfo) {
    const r = await d.verify<AppleRenewal>(n.data.signedRenewalInfo);
    if (!r.ok) return { status: "rejected", reason: `renewal:${r.reason}` };
    renewal = r.payload;
  }
  return applyNormalized(normalizeAppleNotification(n, tx, renewal), tx, d.store);
}

/**
 * A StoreKit 2 signed transaction submitted by the app (purchase or restore).
 * The Apple signature is verified here; the transaction's appAccountToken must
 * be an intent the signed-in user created. Idempotent.
 */
export async function processAppleClientTransaction(
  signedTransaction: string, d: { verify: Verifier; store: BillingStore; expectedBundleId: string; userId: string },
): Promise<ProcessResult> {
  const t = await d.verify<AppleTransaction & { bundleId?: string; signedDate?: number }>(signedTransaction);
  if (!t.ok) return { status: "rejected", reason: `signature:${t.reason}` };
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
  return applyNormalized(norm, tx, d.store);
}

async function applyNormalized(norm: ReturnType<typeof normalizeAppleNotification>, tx: AppleTransaction | null, store: BillingStore): Promise<ProcessResult> {
  if (!norm.ok) return { status: "skipped", detail: norm.reason };
  const event = norm.event;
  const orig = event.originalTransactionId;
  const skip = async (detail: string, extra: Record<string, unknown> = {}): Promise<ProcessResult> => {
    await store.audit({ originalTransactionId: orig, action: `skipped:${detail}`, detail: { event_id: event.eventId, kind: event.kind, ...extra } });
    return { status: "skipped", detail };
  };

  if (!norm.appAccountToken) return skip("no_account_token");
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
    outcome = await store.applyVerified({ intentId: norm.appAccountToken, args });
  } catch (e) {
    const msg = (e as StoreError).message ?? "";
    if (args.status === "trialing" && (msg === "trial_already_used" || msg === "business_trial_not_allowed")) {
      // Apple already granted the trial. Honour it as paid access for its period instead of
      // leaving a customer who holds a valid Apple subscription with no entitlement.
      args = { ...args, status: "active" };
      flagged = flagged ?? "user_already_trialed";
      outcome = await store.applyVerified({ intentId: norm.appAccountToken, args });
    } else if (/one_current_subscription_per_space|duplicate key/.test(msg + (e as StoreError).code)) {
      return skip("duplicate_subscription_for_space", { needs_review: true });
    } else if (PERMANENT.has(msg)) {
      return skip(msg, { needs_review: true });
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

export type { BillingEvent };

// Purchased OneLedger Credits: one grant path for every store (migration 20270325000200).
//
// A store adapter (Apple here; Google Play and IremboPay in ./providers) turns a VERIFIED store
// purchase into a PackPurchase. grantPackPurchase / refundPackPurchase hand it to the database
// (credit_purchase_grant / credit_purchase_refund), which decides everything else: whether credits
// and that provider's purchases are on, whether the pack exists and is active, sandbox rules, and
// idempotency on the store transaction id. Every side effect goes through CreditPurchaseStore, so
// this file is testable without a database (purchases_test.ts).
import type { AppleTransaction } from "../../shared/billing/apple.ts";
import type { AppleVerifier, JwsResult } from "../billing/apple-types.ts";

export type PurchaseProvider = "apple" | "google" | "irembo";
export type PurchaseEnvironment = "production" | "sandbox";

/** A store purchase whose signature (or server-to-server receipt) has already been verified. */
export type PackPurchase = {
  provider: PurchaseProvider;
  userId: string;
  productId: string;
  /** The store's id for this one purchase (Apple transactionId, Google orderId, Irembo invoice). */
  transactionRef: string;
  environment: PurchaseEnvironment;
  /** The store already refunded or revoked it: record it, never grant. */
  revoked: boolean;
};

export type Pack = { productId: string; credits: number; label: string };
export type PacksForSale = { on: boolean; packs: Pack[]; productIds: string[] };

export interface CreditPurchaseStore {
  /** credit_packs_for_sale(provider). */
  packsForSale(provider: PurchaseProvider): Promise<PacksForSale>;
  /** credit_purchase_grant. Throws { message } with the database refusal (e.g. "pack_inactive"). */
  grant(p: PackPurchase): Promise<{ status: "granted" | "duplicate" | "refunded"; credits: number; balance: number }>;
  /** credit_purchase_refund. Never refused by a switch: a refund is always honoured. */
  refund(r: { provider: PurchaseProvider; transactionRef: string; userId: string | null; productId: string; environment: PurchaseEnvironment; reason: string }):
    Promise<{ status: "refunded" | "duplicate" | "recorded"; removed: number }>;
}

export type GrantResult =
  | { status: "granted" | "duplicate" | "refunded"; credits: number; balance: number }
  | { status: "refused"; reason: GrantRefusal }
  | { status: "rejected"; reason: string };

/** Database refusals that are final for this purchase as things stand (retrying will not help). */
export const GRANT_REFUSALS = [
  "credits_disabled", "purchases_disabled", "sandbox_disabled", "unknown_pack", "pack_inactive",
  "belongs_to_another_account", "invalid_purchase",
] as const;
export type GrantRefusal = (typeof GRANT_REFUSALS)[number];

const refusalOf = (e: unknown): GrantRefusal | null => {
  const m = (e as { message?: unknown })?.message;
  return typeof m === "string" ? (GRANT_REFUSALS.find((r) => m.includes(r)) ?? null) : null;
};

/** The one grant path: every store adapter ends here. A transient database error is thrown (retry). */
export async function grantPackPurchase(p: PackPurchase, store: CreditPurchaseStore): Promise<GrantResult> {
  try {
    return await store.grant(p);
  } catch (e) {
    const reason = refusalOf(e);
    if (reason) return { status: "refused", reason };
    throw e;
  }
}

/** What the app shows for a refusal. Never internals. */
export function purchaseRefusalMessage(reason: GrantRefusal): string {
  switch (reason) {
    case "belongs_to_another_account":
      return "This purchase belongs to a different OneLedger account. Sign in to that account to use it.";
    case "credits_disabled":
    case "purchases_disabled":
    case "sandbox_disabled":
    case "unknown_pack":
    case "pack_inactive":
      return "We couldn't add these credits yet. Your purchase is kept and will be added automatically. You won't be charged again.";
    default:
      return "That purchase couldn't be read.";
  }
}

// ---------------------------------------------------------------------------
// Apple (StoreKit 2 consumables)
// ---------------------------------------------------------------------------

type AppleConsumable = AppleTransaction & { bundleId?: string; type?: string };

const appleEnvironment = (e: string | undefined): PurchaseEnvironment | null =>
  e === "Production" ? "production" : e === "Sandbox" ? "sandbox" : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function verified<T>(r: JwsResult<unknown>): { ok: true; payload: T } | { ok: false; reason: string } {
  if (r.ok) return { ok: true, payload: r.payload as T };
  if (r.retryable) throw new Error(`verification temporarily unavailable: ${r.reason}`);
  return { ok: false, reason: r.reason };
}

/**
 * A StoreKit 2 signed transaction for a credit pack, submitted by the app. Verified with the same
 * Apple verifier as subscriptions. The app buys with appAccountToken = the person's auth user id,
 * so the transaction must name the caller; anyone else's purchase is refused.
 */
export async function processApplePackTransaction(
  signedTransaction: string,
  d: { verify: AppleVerifier; store: CreditPurchaseStore; expectedBundleId: string; userId: string },
): Promise<GrantResult> {
  const t = verified<AppleConsumable>(await d.verify.transaction(signedTransaction));
  if (!t.ok) return { status: "rejected", reason: `signature:${t.reason}` };
  const tx = t.payload;
  if (tx.bundleId !== d.expectedBundleId) return { status: "rejected", reason: "bundle_mismatch" };
  const environment = appleEnvironment(tx.environment);
  if (!environment || !tx.transactionId || !tx.productId) return { status: "rejected", reason: "malformed" };
  if (!tx.appAccountToken || !UUID.test(tx.appAccountToken)) return { status: "rejected", reason: "no_account_token" };
  if (tx.appAccountToken.toLowerCase() !== d.userId.toLowerCase()) return { status: "refused", reason: "belongs_to_another_account" };
  return grantPackPurchase({
    provider: "apple", userId: d.userId, productId: tx.productId, transactionRef: String(tx.transactionId),
    environment, revoked: typeof tx.revocationDate === "number",
  }, d.store);
}

/** Is this verified notification about a credit pack? Packs are any product in the catalogue, active or not. */
export async function isApplePack(productId: string | undefined, store: CreditPurchaseStore): Promise<boolean> {
  if (!productId) return false;
  return (await store.packsForSale("apple")).productIds.includes(productId);
}

export type PackNotificationResult = { status: "granted" | "duplicate" | "refunded" | "recorded" | "skipped"; detail: string };

/**
 * An App Store Server Notification whose transaction is a credit pack (already verified by the
 * caller). REFUND / REVOKE take back only the unspent part of that purchase (credit_purchase_refund).
 * ONE_TIME_CHARGE grants it, so a purchase still arrives if the app never submitted it. Anything else
 * (CONSUMPTION_REQUEST, REFUND_DECLINED, TEST...) is acknowledged and ignored.
 */
export async function applyApplePackNotification(
  n: { notificationType: string; subtype?: string },
  tx: AppleConsumable,
  store: CreditPurchaseStore,
): Promise<PackNotificationResult | { status: "refused"; reason: GrantRefusal } | { status: "rejected"; reason: string }> {
  const environment = appleEnvironment(tx.environment);
  if (!environment || !tx.transactionId || !tx.productId) return { status: "rejected", reason: "malformed" };
  const userId = tx.appAccountToken && UUID.test(tx.appAccountToken) ? tx.appAccountToken.toLowerCase() : null;
  if (n.notificationType === "REFUND" || n.notificationType === "REVOKE") {
    const r = await store.refund({ provider: "apple", transactionRef: String(tx.transactionId), userId, productId: tx.productId,
      environment, reason: n.notificationType });
    return { status: r.status, detail: `removed:${r.removed}` };
  }
  if (n.notificationType === "ONE_TIME_CHARGE") {
    if (!userId) return { status: "skipped", detail: "no_account_token" };
    const g = await grantPackPurchase({ provider: "apple", userId, productId: tx.productId, transactionRef: String(tx.transactionId),
      environment, revoked: typeof tx.revocationDate === "number" }, store);
    return g.status === "refused" || g.status === "rejected" ? g : { status: g.status, detail: "one_time_charge" };
  }
  return { status: "skipped", detail: `ignored:${n.notificationType}` };
}

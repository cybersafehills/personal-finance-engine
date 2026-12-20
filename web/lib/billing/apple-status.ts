// Apple "Get All Subscription Statuses" -> RemoteSubscription, for reconciliation.
// The App Store Server API client and verifier are injected, so this is testable
// without credentials. Credentials needed in production (never committed):
//   APPLE_IAP_KEY_P8, APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID  (App Store Connect > Users and Access > Integrations > In-App Purchase)
import { toVerifiedEvent, type BillingEvent } from "../../shared/billing/lifecycle.ts";
import { productByAppleId } from "../../shared/billing/products.ts";
import type { RemoteSubscription } from "../../shared/billing/reconcile.ts";
import type { AppleRenewal, AppleTransaction } from "../../shared/billing/apple.ts";
import { isAppleFreeTrial } from "../../shared/billing/apple.ts";
import type { AppleVerifier } from "./apple-types.ts";

// Apple's Status enum (App Store Server API): 1 active, 2 expired, 3 billing retry, 4 grace, 5 revoked.
export type StatusItem = { status?: number; signedTransactionInfo?: string; signedRenewalInfo?: string };
export type StatusClient = {
  getAllSubscriptionStatuses(anyTransactionId: string): Promise<{ data?: { lastTransactions?: StatusItem[] }[] }>;
};

const iso = (t?: number) => (typeof t === "number" ? new Date(t).toISOString() : null);

/** Pure: one verified status entry to the status OneLedger should hold. Same translation as notifications. */
export function remoteFromAppleStatus(status: number, tx: AppleTransaction, renewal: AppleRenewal | null, now: Date): RemoteSubscription | null {
  const product = productByAppleId(tx.productId);
  if (!product) return null;
  const kind = status === 1 ? "renewal" : status === 2 ? "expired" : status === 3 || status === 4 ? "renewal_failed" : status === 5 ? "revoke" : null;
  if (!kind) return null;
  const ev: BillingEvent = {
    provider: "apple", eventId: `status:${tx.transactionId}`, kind, originalTransactionId: tx.originalTransactionId,
    transactionId: tx.transactionId, productKey: product.key, occurredAt: now.toISOString(), periodStart: iso(tx.purchaseDate),
    periodEnd: iso(tx.expiresDate), graceEnd: status === 4 ? iso(renewal?.gracePeriodExpiresDate) : null, isTrial: isAppleFreeTrial(tx),
    autoRenew: renewal?.autoRenewStatus === undefined ? null : renewal.autoRenewStatus === 1,
    environment: tx.environment === "Sandbox" ? "sandbox" : "production",
  };
  const t = toVerifiedEvent(ev);
  if (!t.apply) return null;
  // Auto-renew off on an active subscription is stored as `cancelled`.
  const stored = status === 1 && ev.autoRenew === false && t.args.status === "active" ? "cancelled" : t.args.status;
  return { provider: "apple", subscriptionRef: tx.originalTransactionId, status: stored, productKey: product.key, periodEnd: t.args.periodEnd };
}

export async function fetchAppleStatuses(
  c: { client: StatusClient; verify: AppleVerifier; now: Date }, originalTransactionId: string,
): Promise<RemoteSubscription[]> {
  const res = await c.client.getAllSubscriptionStatuses(originalTransactionId);
  const out: RemoteSubscription[] = [];
  for (const group of res.data ?? []) {
    for (const item of group.lastTransactions ?? []) {
      if (!item.signedTransactionInfo || item.status === undefined) continue;
      const t = await c.verify.transaction(item.signedTransactionInfo);
      if (!t.ok) { if (t.retryable) throw new Error(`verification temporarily unavailable: ${t.reason}`); continue; }
      let renewal: AppleRenewal | null = null;
      if (item.signedRenewalInfo) {
        const r = await c.verify.renewal(item.signedRenewalInfo);
        if (r.ok) renewal = r.payload as AppleRenewal;
      }
      const remote = remoteFromAppleStatus(item.status, t.payload as AppleTransaction, renewal, c.now);
      if (remote) out.push(remote);
    }
  }
  return out;
}

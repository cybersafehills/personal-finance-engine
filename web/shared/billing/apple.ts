// App Store Server Notifications V2 -> BillingEvent. Pure mapping over already
// verified and decoded payloads; signature verification lives in
// web/lib/billing/apple-jws.ts and must run first.
import type { BillingEvent, EventKind } from "./lifecycle.ts";
import { productByAppleId } from "./products.ts";

export type AppleNotification = {
  notificationType: string;
  subtype?: string;
  notificationUUID: string;
  signedDate: number;
  data?: { environment?: string; bundleId?: string };
};
export type AppleTransaction = {
  transactionId: string;
  originalTransactionId: string;
  productId: string;
  purchaseDate?: number;
  expiresDate?: number;
  offerType?: number;
  offerDiscountType?: string;
  appAccountToken?: string;
  environment?: string;
  revocationDate?: number;
};
export type AppleRenewal = {
  autoRenewStatus?: number;
  autoRenewProductId?: string;
  gracePeriodExpiresDate?: number;
  isInBillingRetryPeriod?: boolean;
};

export type Normalized =
  | { ok: true; event: BillingEvent; appAccountToken: string | null }
  | { ok: false; reason: "ignored_type" | "unknown_product" | "missing_transaction" | "missing_dates" };

const iso = (t?: number): string | null => (typeof t === "number" ? new Date(t).toISOString() : null);

/** Apple's "introductory free trial": an introductory offer (1) priced as a free trial. */
export const isAppleFreeTrial = (t: AppleTransaction): boolean => t.offerType === 1 && t.offerDiscountType === "FREE_TRIAL";

function kindFor(type: string, subtype: string | undefined): EventKind | null {
  switch (type) {
    case "SUBSCRIBED": case "OFFER_REDEEMED": return "purchase";
    case "DID_RENEW": case "RENEWAL_EXTENDED": case "REFUND_REVERSED": return "renewal";
    case "DID_FAIL_TO_RENEW": return "renewal_failed";
    case "GRACE_PERIOD_EXPIRED": return "grace_expired";
    case "EXPIRED": return "expired";
    case "DID_CHANGE_RENEWAL_STATUS": return "auto_renew_changed";
    case "DID_CHANGE_RENEWAL_PREF": return subtype === "UPGRADE" ? "product_changed" : "renewal_pref_changed";
    case "REFUND": return "refund";
    case "REVOKE": return "revoke";
    default: return null; // TEST, PRICE_INCREASE, REFUND_DECLINED, CONSUMPTION_REQUEST, ...
  }
}

export function normalizeAppleNotification(
  n: AppleNotification, tx: AppleTransaction | null, renewal: AppleRenewal | null,
): Normalized {
  const kind = kindFor(n.notificationType, n.subtype);
  if (!kind) return { ok: false, reason: "ignored_type" };
  if (!tx?.originalTransactionId || !tx.transactionId) return { ok: false, reason: "missing_transaction" };
  // A downgrade names the NEXT product in renewal info, not in the current transaction.
  const targetId = kind === "renewal_pref_changed" && renewal?.autoRenewProductId ? renewal.autoRenewProductId : tx.productId;
  const product = productByAppleId(targetId);
  if (!product) return { ok: false, reason: "unknown_product" };
  const periodEnd = iso(tx.expiresDate);
  if ((kind === "purchase" || kind === "renewal") && !periodEnd) return { ok: false, reason: "missing_dates" };

  const autoRenew = n.notificationType === "DID_CHANGE_RENEWAL_STATUS"
    ? n.subtype === "AUTO_RENEW_ENABLED"
    : renewal?.autoRenewStatus === undefined ? null : renewal.autoRenewStatus === 1;

  return {
    ok: true,
    appAccountToken: tx.appAccountToken ?? null,
    event: {
      provider: "apple",
      eventId: n.notificationUUID,
      kind,
      originalTransactionId: tx.originalTransactionId,
      transactionId: tx.transactionId,
      productKey: product.key,
      occurredAt: new Date(n.signedDate).toISOString(),
      periodStart: iso(tx.purchaseDate),
      periodEnd,
      graceEnd: iso(renewal?.gracePeriodExpiresDate),
      isTrial: isAppleFreeTrial(tx),
      autoRenew,
      environment: (n.data?.environment ?? tx.environment) === "Sandbox" ? "sandbox" : "production",
      workspaceId: null,
      userId: null,
    },
  };
}

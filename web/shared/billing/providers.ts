// Provider adapter contracts. A provider adapter turns ONE verified provider fact
// into a BillingEvent; everything after that (translation, the database boundary,
// ledger, audit, parking, reconciliation) is shared and provider-independent.
//
// Apple: web/shared/billing/apple.ts. Google Play: below (not wired to a route; it
// must not delay the iOS release). IremboPay: contract only - no recurring-payment
// capability, webhook signature or API shape has been confirmed, so none is assumed.
import type { BillingEvent, Provider } from "./lifecycle.ts";
import { PRODUCTS, type BillingInterval, type ProductKey } from "./products.ts";

export type Normalized<Extra = object> =
  | ({ ok: true; event: BillingEvent; accountToken: string | null } & Extra)
  | { ok: false; reason: string };

/** What every adapter provides. `Raw` is the provider's already-VERIFIED payload type. */
export interface ProviderAdapter<Raw> {
  provider: Provider;
  normalize(raw: Raw, ctx: { now: Date }): Normalized;
}

/** A provider with no confirmed contract. Refuses everything rather than guessing. */
export const unconfiguredAdapter = (provider: Provider): ProviderAdapter<unknown> => ({
  provider,
  normalize: () => ({ ok: false, reason: `${provider}_contract_unconfirmed` }),
});

/** End of the paid period starting at `start`, for providers that report payments, not periods. */
export function periodEndFor(interval: BillingInterval, start: Date): Date {
  const d = new Date(start.getTime());
  if (interval === "weekly") d.setUTCDate(d.getUTCDate() + 7);
  else if (interval === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d;
}

// ---- Google Play Billing (future; independently configurable) ---------------------------------
// Real-time developer notification types, from Google's documented SubscriptionNotification:
export const GOOGLE_RTDN = {
  RECOVERED: 1, RENEWED: 2, CANCELED: 3, PURCHASED: 4, ON_HOLD: 5, IN_GRACE_PERIOD: 6, RESTARTED: 7,
  PRICE_CHANGE_CONFIRMED: 8, DEFERRED: 9, PAUSED: 10, PAUSE_SCHEDULE_CHANGED: 11, REVOKED: 12, EXPIRED: 13,
} as const;

/** The subset of Play Developer API `purchases.subscriptionsv2.get` the adapter reads. */
export type GoogleSubscription = {
  subscriptionState: string; // SUBSCRIPTION_STATE_ACTIVE | _IN_GRACE_PERIOD | _ON_HOLD | _CANCELED | _EXPIRED | _PAUSED | _PENDING
  startTime?: string;
  lineItems?: { productId: string; expiryTime?: string; autoRenewingPlan?: { autoRenewEnabled?: boolean }; offerDetails?: { offerTags?: string[] } }[];
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  latestOrderId?: string;
  testPurchase?: object;
};
export type GoogleRtdn = { eventTimeMillis: string; messageId: string; notificationType: number; purchaseToken: string };

/**
 * Unwired. `resolveProduct` is injected because no Google product ids have been assigned
 * (BillingProduct.googleProductId is null). Verify against Google's current documentation
 * and a real test purchase before enabling.
 */
export function googleAdapter(resolveProduct: (googleProductId: string) => ProductKey | undefined): ProviderAdapter<{ rtdn: GoogleRtdn; subscription: GoogleSubscription }> {
  return {
    provider: "google",
    normalize({ rtdn, subscription }) {
      const item = subscription.lineItems?.[0];
      const productKey = item ? resolveProduct(item.productId) : undefined;
      if (!item || !productKey) return { ok: false, reason: "unknown_product" };
      const t = GOOGLE_RTDN;
      const state = subscription.subscriptionState;
      let kind: BillingEvent["kind"] | null = null;
      switch (rtdn.notificationType) {
        case t.PURCHASED: case t.RESTARTED: kind = "purchase"; break;
        case t.RENEWED: case t.RECOVERED: kind = "renewal"; break;
        case t.IN_GRACE_PERIOD: case t.ON_HOLD: kind = "renewal_failed"; break;
        case t.CANCELED: kind = "auto_renew_changed"; break;
        case t.EXPIRED: kind = "expired"; break;
        case t.REVOKED: kind = "revoke"; break;
      }
      if (!kind) return { ok: false, reason: "ignored_type" };
      const periodEnd = item.expiryTime ?? null;
      if ((kind === "purchase" || kind === "renewal") && !periodEnd) return { ok: false, reason: "missing_dates" };
      const trial = (item.offerDetails?.offerTags ?? []).includes("free-trial");
      return {
        ok: true, accountToken: subscription.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null,
        event: {
          provider: "google", eventId: rtdn.messageId, kind, originalTransactionId: rtdn.purchaseToken, transactionId: subscription.latestOrderId ?? null,
          productKey, occurredAt: new Date(Number(rtdn.eventTimeMillis)).toISOString(), periodStart: subscription.startTime ?? null, periodEnd,
          // Grace period: Play reports the access window as the expiry time while in grace.
          graceEnd: state === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" ? periodEnd : null,
          isTrial: trial, autoRenew: kind === "auto_renew_changed" ? false : item.autoRenewingPlan?.autoRenewEnabled ?? null,
          environment: subscription.testPurchase ? "sandbox" : "production",
        },
      };
    },
  };
}

export const ALL_PRODUCT_KEYS: readonly ProductKey[] = PRODUCTS.map((p) => p.key);

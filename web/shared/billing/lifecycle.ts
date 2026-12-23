// Provider-independent lifecycle events and their translation into the existing
// database boundary (20270211000100 `apply_verified_subscription_event`).
//
// The DATABASE owns state, ordering (provider_occurred_at), idempotency
// (provider_events), one-current-subscription-per-Space, one-trial-per-customer
// and the plan -> workspace tier mapping. This file only turns a provider fact
// into the arguments that function accepts. Pure: no clock, no I/O.
import type { ProductKey } from "./products.ts";

/** Matches subscription_provider_controls.provider. */
export type Provider = "apple" | "google" | "irembo";
export type BillingEnvironment = "production" | "sandbox";

/** verified_subscriptions.status */
export type VerifiedStatus = "trialing" | "active" | "pending" | "past_due" | "cancelled" | "expired" | "refunded" | "revoked";

/** Statuses that grant paid access in the database (tier stays paid). */
export const ACCESS_STATUSES: readonly VerifiedStatus[] = ["trialing", "active", "cancelled"];

export type EventKind =
  | "purchase" | "renewal" | "renewal_failed" | "grace_expired" | "expired"
  | "auto_renew_changed" | "product_changed" | "renewal_pref_changed" | "refund" | "revoke";

export type BillingEvent = {
  provider: Provider;
  eventId: string;
  kind: EventKind;
  originalTransactionId: string;
  transactionId: string | null;
  productKey: ProductKey;
  occurredAt: string;
  periodStart: string | null;
  periodEnd: string | null;
  graceEnd: string | null;
  isTrial: boolean;
  autoRenew: boolean | null;
  environment: BillingEnvironment;
};

/** Arguments of apply_verified_subscription_event (minus the intent). */
export type VerifiedEventArgs = {
  eventId: string; subscriptionRef: string; productId: ProductKey; status: VerifiedStatus;
  periodEnd: string | null; occurredAt: string;
};

export type Translation = { apply: true; args: VerifiedEventArgs } | { apply: false; reason: "no_state_change" | "missing_period" };

const ms = (iso: string | null) => (iso ? Date.parse(iso) : NaN);

/** The paid period is over but the provider still gives access while it retries the payment. */
const inGrace = (ev: BillingEvent): boolean =>
  ev.graceEnd !== null && ms(ev.graceEnd) > ms(ev.occurredAt) && (ev.periodEnd === null || ms(ev.graceEnd) > ms(ev.periodEnd));

/**
 * How each provider fact becomes a database status. Choices worth knowing:
 *  - Grace period: access continues until the grace end, expressed as `active`
 *    with period_end = graceEnd, so the database's expiry sweep and tier logic
 *    need no new status. If Apple later renews, the new period replaces it.
 *    Turning auto-renew on or off during grace keeps access until the grace end too.
 *  - Billing retry (no grace or grace over): `past_due`, which keeps the
 *    Space's single subscription slot but grants no paid tier.
 *  - Auto-renew off: `cancelled`, which the database treats as paid until period_end.
 *  - Downgrade at next renewal: no change now; the new product arrives with the renewal.
 */
export function toVerifiedEvent(ev: BillingEvent): Translation {
  const base = { eventId: ev.eventId, subscriptionRef: ev.originalTransactionId, productId: ev.productKey, occurredAt: ev.occurredAt };
  const withStatus = (status: VerifiedStatus, periodEnd: string | null): Translation =>
    ["trialing", "active", "cancelled", "past_due"].includes(status) && !periodEnd
      ? { apply: false, reason: "missing_period" }
      : { apply: true, args: { ...base, status, periodEnd } };
  switch (ev.kind) {
    case "purchase":
    case "renewal":
      return withStatus(ev.isTrial ? "trialing" : ev.autoRenew === false ? "cancelled" : "active", ev.periodEnd);
    case "product_changed":
      return withStatus(ev.autoRenew === false ? "cancelled" : "active", ev.periodEnd);
    case "renewal_failed":
      return ev.graceEnd && ms(ev.graceEnd) > ms(ev.occurredAt) ? withStatus("active", ev.graceEnd) : withStatus("past_due", ev.periodEnd);
    case "grace_expired":
      return withStatus("past_due", ev.periodEnd);
    case "auto_renew_changed":
      return withStatus(ev.autoRenew === false ? "cancelled" : ev.isTrial ? "trialing" : "active", inGrace(ev) ? ev.graceEnd : ev.periodEnd);
    case "expired":
      return withStatus("expired", ev.periodEnd);
    case "refund":
      return withStatus("refunded", ev.periodEnd);
    case "revoke":
      return withStatus("revoked", ev.periodEnd);
    case "renewal_pref_changed":
      return { apply: false, reason: "no_state_change" };
  }
}

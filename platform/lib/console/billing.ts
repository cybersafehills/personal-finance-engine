// Shapes of console_billing_overview(), console_billing_review_queue() and
// console_billing_activity() (view_billing, MFA, aggregate and masked; no payloads).
// There is deliberately NO write path here: the console can read billing, never edit an
// entitlement. Corrections go through verified provider events or the parked-event reprocessor.

export type BillingOverview = {
  by_status: { provider: string; status: string; subscriptions: number }[];
  trials_active: number;
  expiring_7d: number;
  by_product: { product_id: string; subscriptions: number }[];
  estimated_monthly_recurring_rwf: number;
  revenue_basis: string;
};
export type ReviewQueue = {
  parked: { id: number; provider: string; kind: string; reason: string; attempts: number; last_reason: string | null; created_at: string; subscription_ref: string | null }[];
  flagged: { at: string; provider: string; action: string; trial_conflict: string | null; subscription_ref: string | null }[];
};

const REASONS: Record<string, string> = {
  no_account_token: "The purchase carried no account token, so it can't be tied to a Space.",
  unknown_purchase_intent: "No matching purchase intent exists.",
  subscription_ownership_conflict: "The subscription already belongs to another user or Space.",
  duplicate_subscription_for_space: "The Space already has a current subscription: possible double payment.",
  owner_required: "The buyer is no longer an owner of the Space.",
  purchase_intent_expired_or_mismatched: "The purchase intent expired or named a different product.",
};
export const reasonLabel = (code: string): string => REASONS[code] ?? code;

/** A double payment needs a human and the store's own refund process; the console never issues one. */
export const needsRefundReview = (reason: string): boolean => reason === "duplicate_subscription_for_space";

export const formatRwf = (n: number): string => `RWF ${new Intl.NumberFormat("en-US").format(n)}`;

/** Share of live subscriptions that are in a trial. */
export function trialShare(o: BillingOverview): number {
  const live = o.by_status.filter((s) => ["trialing", "active", "cancelled"].includes(s.status)).reduce((n, s) => n + s.subscriptions, 0);
  return live === 0 ? 0 : o.trials_active / live;
}

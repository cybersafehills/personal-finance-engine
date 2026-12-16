// Shapes of console_billing_overview(), console_billing_review_queue(), console_billing_activity()
// and console_billing_sandbox_spaces() (view_billing, MFA, aggregate and masked; no payloads).
// There is deliberately NO write path here: the console can read billing, never edit a
// billed plan. (Free access is a separate override: access-grants.ts.) Corrections go through verified provider events or the parked-event reprocessor.

export type BillingOverview = {
  by_status: { provider: string; status: string; subscriptions: number }[];
  trials_active: number;
  expiring_7d: number;
  sandbox_subscriptions: number;
  by_product: { product_id: string; subscriptions: number }[];
  estimated_monthly_recurring_rwf: number;
  revenue_basis: string;
};
/** 30 days open: flagged. 90 days open with no review since: review_required. Nothing is ever deleted by either. */
export type Escalation = "flagged" | "review_required";
export type ReviewDecision = "retain_open" | "resolve_manually" | "contact_provider" | "legal_hold";
export type ReviewQueue = {
  parked: {
    id: number; provider: string; kind: string; reason: string; attempts: number; last_reason: string | null; created_at: string;
    age_days: number; escalation: Escalation | null; review_decision: ReviewDecision | null; reviewed_at: string | null; subscription_ref: string | null;
  }[];
  escalation_counts: { flagged: number; review_required: number };
  flagged: { at: string; provider: string; action: string; trial_conflict: string | null; subscription_ref: string | null }[];
};
/** console_billing_sandbox_spaces(): read only. Every reference is masked (...last4) and each read is audited. */
export type SandboxSpaces = {
  sandbox_enabled: boolean;
  spaces: { space_ref: string; note: string; added_at: string; holds_production_subscription: boolean; sandbox_subscriptions: number }[];
  recent_changes: { at: string; action: "sandbox_allowlist:added" | "sandbox_allowlist:removed" | string; space_ref: string | null }[];
  access: string;
};

export const ESCALATION_LABEL: Record<Escalation, string> = {
  flagged: "Open for 30+ days",
  review_required: "Open for 90+ days: a retention and resolution review is required",
};
/** The sandbox boundary is only fully open when the switch is on AND at least one Space is allowlisted. A production Space on the list is a defect. */
export function sandboxRisk(s: SandboxSpaces): "closed" | "open" | "defect" {
  if (s.spaces.some((x) => x.holds_production_subscription)) return "defect";
  return s.sandbox_enabled && s.spaces.length > 0 ? "open" : "closed";
}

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

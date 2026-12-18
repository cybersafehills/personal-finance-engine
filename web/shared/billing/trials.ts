// Seven-day introductory trial: eligibility foundation.
//
// The database already refuses a second trial per customer for the providers it
// controls (`trial_already_used`). This file adds what the database cannot know:
//  - Apple decides introductory-offer eligibility (once per Apple ID per
//    subscription group). The server never claims an Apple customer is eligible
//    and never rejects an Apple-granted trial; a conflict with OneLedger's own
//    history is recorded for review and the trial is honoured.
//  - Business has no trial (the database refuses it too).
//  - Workspace-level history is checked as well as user-level history.
import type { Provider } from "./lifecycle.ts";
import type { BillingPlan, ProductKey } from "./products.ts";

// VIP is retired from sale (18 December 2026), so the free week is now offered on Personal only.
export const TRIAL_PLANS: readonly BillingPlan[] = ["personal"];
export const planHasTrial = (plan: BillingPlan): boolean => TRIAL_PLANS.includes(plan);

export type TrialRecord = {
  provider: Provider;
  userId: string;
  workspaceId: string | null;
  originalTransactionId: string | null;
  productKey: ProductKey;
  startedAt: string;
};

export type TrialDenial = "user_already_trialed" | "workspace_already_trialed";
export type OwnedTrialDecision = { eligible: true } | { eligible: false; reason: TrialDenial };

/** For providers whose trials OneLedger controls. Any earlier trial, on any provider, plan or interval, counts. */
export function decideOwnedTrial(history: readonly TrialRecord[], who: { userId: string; workspaceId: string | null }): OwnedTrialDecision {
  if (history.some((t) => t.userId === who.userId)) return { eligible: false, reason: "user_already_trialed" };
  if (who.workspaceId && history.some((t) => t.workspaceId === who.workspaceId)) return { eligible: false, reason: "workspace_already_trialed" };
  return { eligible: true };
}

/** An Apple trial conflicts with history other than itself; it is recorded and flagged, never rejected. */
export function auditAppleTrial(history: readonly TrialRecord[], who: { userId: string; workspaceId: string | null; originalTransactionId: string }): TrialDenial | null {
  const d = decideOwnedTrial(history.filter((t) => t.originalTransactionId !== who.originalTransactionId), who);
  return d.eligible ? null : d.reason;
}

/**
 * Whether a trial offer may be shown for a product. Apple: only StoreKit's own
 * answer counts (unknown hides it). Other providers: the server's decision.
 */
export function showTrialOffer(input:
  | { provider: "apple"; plan: BillingPlan; storeKitEligible: boolean | null }
  | { provider: Exclude<Provider, "apple">; plan: BillingPlan; history: readonly TrialRecord[]; userId: string; workspaceId: string | null },
): boolean {
  if (!planHasTrial(input.plan)) return false;
  if (input.provider === "apple") return input.storeKitEligible === true;
  return decideOwnedTrial(input.history, input).eligible;
}

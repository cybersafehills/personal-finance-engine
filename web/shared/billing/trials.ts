// Seven-day introductory trial: eligibility foundation.
//
// Authority differs by provider:
//  - Apple decides introductory-offer eligibility (once per Apple ID per
//    subscription group). The server never claims an Apple customer is
//    eligible, and never blocks Apple from granting a trial. It can only
//    record the trial and flag a conflict with OneLedger's own history.
//  - IremboPay (and any future provider that does not police trials itself)
//    is decided here, from the account, workspace and history.
// Switching plan, billing interval or provider never resets history.
import type { Provider } from "./lifecycle.ts";
import type { ProductKey } from "./products.ts";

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

export type AppleTrialAudit = { record: true; conflict: TrialDenial | null };

/**
 * Apple already granted a trial. Always record it; report (never reject) a
 * conflict so an admin can review a possible abuse pattern.
 */
export function auditAppleTrial(history: readonly TrialRecord[], who: { userId: string; workspaceId: string | null; originalTransactionId: string }): AppleTrialAudit {
  const earlier = history.filter((t) => t.originalTransactionId !== who.originalTransactionId);
  const d = decideOwnedTrial(earlier, who);
  return { record: true, conflict: d.eligible ? null : d.reason };
}

/**
 * Whether a trial offer may be shown. For Apple only StoreKit's own answer
 * counts, and unknown means hidden; the server history is deliberately ignored.
 */
export function showTrialOffer(input:
  | { provider: "apple"; storeKitEligible: boolean | null }
  | { provider: Exclude<Provider, "apple">; history: readonly TrialRecord[]; userId: string; workspaceId: string | null },
): boolean {
  if (input.provider === "apple") return input.storeKitEligible === true;
  return decideOwnedTrial(input.history, input).eligible;
}

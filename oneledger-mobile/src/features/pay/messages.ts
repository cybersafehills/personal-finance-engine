import { getMessages, lookup } from "@/i18n/messages";
// Wording mirrors the web review screen (web/lib/ussd/messages.ts) so the two
// say the same thing about who authorises a payment.

// Getters: each line is read in the language chosen at the time.
export const PAY_COPY = {
  get reviewTitle() { return getMessages().pay.notices.reviewTitle; },
  // Shorter than the web's wording: one line a payer will actually read.
  get handoffNotice() { return getMessages().pay.notices.handoffNotice; },
  get feeNotice() { return getMessages().pay.notices.feeNotice; },
  get noRoute() { return getMessages().pay.notices.noRoute; },
  get iosHint() { return getMessages().pay.notices.iosHint; },
  get afterHandoff() { return getMessages().pay.notices.afterHandoff; },
  get dialerFailed() { return getMessages().pay.notices.dialerFailed; },
};

const STATES = [
  "draft", "initiated", "awaiting_verification", "expired", "cancelled", "failed", "processing", "reversed", "requires_reconciliation",
];

/** What to say for a payment that has no live result and must not be dialled. */
export function closedNotice(state: string): string {
  if (state === "requires_reconciliation") {
    return getMessages().pay.notices.closedReconciliation;
  }
  if (state === "cancelled") return getMessages().pay.notices.closedCancelled;
  return getMessages().pay.notices.closedOther;
}

/** What stands behind a `successful` payment. Mirrors web/lib/pay/state.ts#statusLabel. */
export type PaymentEvidence = { verified?: boolean; manuallyConfirmed?: boolean };

/**
 * A state's label. "Verified" only with the provider's own evidence; a payment you
 * confirmed yourself says so (docs/adr/0002). A state the app does not recognise
 * reads as neutral progress.
 */
export function stateLabel(state: string, evidence: PaymentEvidence = {}): string {
  const words = getMessages().pay.state;
  if (state === "successful") {
    if (evidence.verified) return words.verified;
    return evidence.manuallyConfirmed ? words.manuallyConfirmed : words.completed;
  }
  return STATES.includes(state) ? (lookup(words, state) ?? words.inProgress) : words.inProgress;
}

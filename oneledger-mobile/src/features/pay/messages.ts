import { getMessages } from "@/i18n";

// Wording mirrors the web review screen (web/lib/ussd/messages.ts) so the two
// say the same thing about who authorises a payment. The words live in the
// language catalog (payStatus); each read gives the current language.

const words = () => getMessages().payStatus;

export const PAY_COPY = {
  get reviewTitle() { return words().reviewTitle; },
  // Shorter than the web's wording: one line a payer will actually read.
  get handoffNotice() { return words().handoffNotice; },
  get feeNotice() { return words().feeNotice; },
  get noRoute() { return words().noRoute; },
  get iosHint() { return words().iosHint; },
  get afterHandoff() { return words().afterHandoff; },
  get dialerFailed() { return words().dialerFailed; },
};

/** What to say for a payment that has no live result and must not be dialled. */
export function closedNotice(state: string): string {
  const m = words();
  if (state === "requires_reconciliation") return m.closedReconciliation;
  if (state === "cancelled") return m.closedCancelled;
  return m.closedOther;
}

/** What stands behind a `successful` payment. Mirrors web/lib/pay/state.ts#statusLabel. */
export type PaymentEvidence = { verified?: boolean; manuallyConfirmed?: boolean };

/**
 * A state's label. "Verified" only with the provider's own evidence; a payment you
 * confirmed yourself says so (docs/adr/0002). A state the app does not recognise
 * reads as neutral progress.
 */
export function stateLabel(state: string, evidence: PaymentEvidence = {}): string {
  const m = words();
  if (state === "successful") {
    if (evidence.verified) return m.verified;
    return evidence.manuallyConfirmed ? m.manuallyConfirmed : m.completed;
  }
  return Object.prototype.hasOwnProperty.call(m.states, state) ? m.states[state] : m.inProgress;
}

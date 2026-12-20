import { getMessages } from "@/i18n/messages";
// The live result of a payment you handed off, mirroring the web's payment page
// (web/components/pay/PaymentResultStatus.tsx): a spinner while we wait for the
// provider's own message, then a result mark. Honest by construction: a mark of
// success needs the server's `successful` state, and a tick also needs the
// provider's own evidence. A payment you confirmed yourself gets a neutral mark
// (docs/adr/0002), and merely opening the dialer is never either.

export type PayPhase = "waiting" | "success" | "failure";

const WAITING = new Set(["initiated", "awaiting_verification", "processing"]);
const FAILURE = new Set(["failed", "expired", "reversed"]);

/** How often the screen asks the server while a payment is waiting. */
export const POLL_MS = 4000;
/** After this long with no provider message, the person who dialled is asked. */
export const STALE_AFTER_MS = 90_000;

/** null = no live mark (a draft, a cancelled payment, or one needing reconciliation). */
export function payPhase(state: string): PayPhase | null {
  if (state === "successful") return "success";
  if (FAILURE.has(state)) return "failure";
  if (WAITING.has(state)) return "waiting";
  return null;
}

export type PhaseCopy = { title: string; body: string };

export function phaseCopy(
  phase: PayPhase,
  intent: { state: string; verified: boolean },
  amountLabel: string,
  recipient: string | null,
): PhaseCopy {
  const words = getMessages().pay.status;
  if (phase === "waiting") {
    return { title: words.waitingTitle, body: words.waitingBody };
  }
  if (phase === "success") {
    return intent.verified
      ? { title: words.sentTitle, body: words.sentBody(amountLabel, recipient) }
      : { title: words.markedTitle, body: words.markedBody(amountLabel, recipient) };
  }
  // A reversal means money moved and came back, and an expiry means nobody knows:
  // neither may say "no money was sent" or invite an unchecked second payment.
  return {
    title: intent.state === "reversed" ? words.reversedTitle : words.failedTitle,
    body: intent.state === "reversed" ? words.reversedBody : intent.state === "expired" ? words.expiredBody : words.failedBody,
  };
}

/** Whether it has waited long enough that the person should be asked what happened. */
export function isStale(updatedAtIso: string, nowMs: number): boolean {
  const at = Date.parse(updatedAtIso);
  return Number.isFinite(at) && nowMs - at >= STALE_AFTER_MS;
}

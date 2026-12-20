import { getMessages } from "@/i18n";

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

// A reversal means money moved and came back, and an expiry means nobody knows:
// neither may say "no money was sent" or invite an unchecked second payment.
export function phaseCopy(
  phase: PayPhase,
  intent: { state: string; verified: boolean },
  amountLabel: string,
  recipient: string | null,
): PhaseCopy {
  const m = getMessages().payStatus;
  if (phase === "waiting") return { title: m.waitingTitle, body: m.waitingBody };
  if (phase === "success") {
    return intent.verified
      ? { title: m.sentTitle, body: m.sentBody(amountLabel, recipient) }
      : { title: m.markedTitle, body: m.markedBody(amountLabel, recipient) };
  }
  return {
    title: intent.state === "reversed" ? m.reversedTitle : m.failedTitle,
    body: intent.state === "reversed" ? m.reversedBody : intent.state === "expired" ? m.expiredBody : m.failedBody,
  };
}

/** Whether it has waited long enough that the person should be asked what happened. */
export function isStale(updatedAtIso: string, nowMs: number): boolean {
  const at = Date.parse(updatedAtIso);
  return Number.isFinite(at) && nowMs - at >= STALE_AFTER_MS;
}

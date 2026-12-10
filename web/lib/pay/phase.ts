// Where a prepared payment stands, in the words the phone app uses. PURE.
// Honest by construction (docs/adr/0002): a tick needs the provider's own
// evidence; a payment you confirmed yourself gets a neutral mark; opening the
// dialer is neither.

export type PayPhase = "waiting" | "success" | "failure";

const WAITING = new Set(["initiated", "awaiting_verification", "processing"]);
const FAILURE = new Set(["failed", "expired", "reversed"]);

/** null = no live mark (a draft, a cancelled payment, or one needing reconciliation). */
export function payPhase(state: string): PayPhase | null {
  if (state === "successful") return "success";
  if (FAILURE.has(state)) return "failure";
  if (WAITING.has(state)) return "waiting";
  return null;
}

/** The payment's place in Review, Dial, Confirm. Reaching a step proves nothing about the money. */
export function payStep(state: string): 1 | 3 | null {
  if (state === "draft") return 1;
  return payPhase(state) === "waiting" ? 3 : null;
}

export const PAY_STEPS = ["Review", "Dial", "Confirm"] as const;

export type PhaseCopy = { title: string; body: string };

// A reversal means money moved and came back, and an expiry means nobody knows:
// neither may say "no money was sent" or invite an unchecked second payment.
const FAILURE_BODY: Record<string, string> = {
  reversed: "This payment was reversed. Check your provider balance before paying again.",
  expired:
    "No confirmation arrived in time. No money has been recorded as sent. If money left your account, don't pay again until you've checked your provider messages.",
};

export function phaseCopy(
  phase: PayPhase,
  intent: { state: string; verified: boolean },
  amountLabel: string,
  recipient: string | null,
): PhaseCopy {
  const who = recipient ? ` to ${recipient}` : "";
  if (phase === "waiting") {
    return { title: "Waiting for confirmation", body: "Usually a few seconds. This updates by itself." };
  }
  if (phase === "success") {
    return intent.verified
      ? { title: "Money sent", body: `${amountLabel}${who} - confirmed by your provider.` }
      : { title: "Marked as sent", body: `${amountLabel}${who} - you confirmed this payment.` };
  }
  return {
    title: intent.state === "reversed" ? "Payment reversed" : "Payment didn't go through",
    body: FAILURE_BODY[intent.state] ?? "No money was sent. You can try again.",
  };
}

/** Initials for a name, or "" when there is no letter to use. */
export function initialsOf(name: string): string {
  return name.trim().split(/\s+/).map((w) => w.match(/\p{L}/u)?.[0] ?? "").join("").slice(0, 2).toUpperCase();
}

/** A success sheet pops up for a payment that went through just now, not for an old one opened later. */
export const SUCCESS_SHEET_WINDOW_MS = 10 * 60_000;

export function isRecentSuccess(updatedAtIso: string, nowMs: number): boolean {
  const at = Date.parse(updatedAtIso);
  return Number.isFinite(at) && nowMs - at >= 0 && nowMs - at <= SUCCESS_SHEET_WINDOW_MS;
}

// How a transaction settled, the same rules as the phone app
// (oneledger-mobile/src/features/transactions/display.ts).

export type SettlementFields = { status: string; settlement_state?: string | null };

export function isFailed(t: SettlementFields): boolean {
  return ["failed", "reversed", "cancelled"].includes(t.settlement_state ?? t.status);
}

export function isPending(t: SettlementFields): boolean {
  return !isFailed(t) &&
    (t.settlement_state != null ? t.settlement_state !== "settled" : t.status !== "success");
}

/** The one badge to show for a transaction that did not settle, or null. */
export function settlementBadge(
  t: SettlementFields,
): { label: string; variant: "attention" | "neutral" } | null {
  if (isFailed(t)) {
    const reversed = t.settlement_state === "reversed" || t.status === "reversed";
    return {
      label: reversed ? "Reversed" : t.status === "cancelled" ? "Cancelled" : "Failed",
      variant: "attention",
    };
  }
  if (isPending(t)) {
    const unknown = t.status === "unknown" || t.settlement_state === "unknown";
    return { label: unknown ? "Unconfirmed" : "Pending", variant: "neutral" };
  }
  return null;
}

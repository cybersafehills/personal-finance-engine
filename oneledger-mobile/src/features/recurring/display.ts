import { formatAmount, isCurrency } from "../../../../web/shared/financial";
import { monthlyEquivalentMinor } from "../../../../web/shared/recurrence";
import { kigaliDateKey } from "@/lib/kigali-time";

import type { RecurringPayment } from "./queries";

/** Kigali's date today, YYYY-MM-DD. */
export function kigaliToday(now: Date = new Date()): string {
  return kigaliDateKey(now.toISOString());
}

/** "RWF 150,000", "About RWF 9,000" when it varies; a plain fallback for an unknown currency. */
export function recurringAmount(p: Pick<RecurringPayment, "amountMinor" | "currency" | "amountVaries">): string {
  const money = isCurrency(p.currency) ? formatAmount(p.amountMinor, p.currency, false) : `${p.currency} ${p.amountMinor}`;
  return p.amountVaries ? `About ${money}` : money;
}

export type MonthlyTotal = { currency: string; outMinor: bigint; inMinor: bigint };

/** What active payments come to in a month, one line per currency (never mixed). */
export function monthlyTotals(list: RecurringPayment[]): MonthlyTotal[] {
  const by = new Map<string, MonthlyTotal>();
  for (const p of list) {
    if (p.status !== "active") continue;
    const t = by.get(p.currency) ?? { currency: p.currency, outMinor: 0n, inMinor: 0n };
    const m = monthlyEquivalentMinor(BigInt(p.amountMinor), p);
    if (p.direction === "out") t.outMinor += m; else t.inMinor += m;
    by.set(p.currency, t);
  }
  return [...by.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

/** "About RWF 160,000 a month going out · RWF 400,000 coming in". */
export function monthlyTotalText(t: MonthlyTotal): string | null {
  if (!isCurrency(t.currency)) return null;
  const parts: string[] = [];
  if (t.outMinor > 0n) parts.push(`${formatAmount(t.outMinor, t.currency, false)} going out`);
  if (t.inMinor > 0n) parts.push(`${formatAmount(t.inMinor, t.currency, false)} coming in`);
  return parts.length ? `About ${parts.join(" · ")} a month` : null;
}

export type PayNowRoute =
  | { pathname: "/pay-again"; params: { txn: string; amount: string } }
  | { pathname: "/pay-new"; params: { type: "pay_person"; amount: string; name?: string } };

/**
 * Where "Pay now" goes, or null when there is nothing to pay from here (money coming
 * in, a paused or ended one, or a currency mobile money can't send). Made from a
 * payment: that payee again, re-checked from the transaction (pay-again hides itself
 * on any doubt). Set up by hand: the pay form, with the amount and who it's for filled
 * in, and the number left to type. Either way the amount can still be changed, and
 * nothing is sent until the person dials the code: OneLedger never moves the money.
 */
export function payNowRoute(
  p: Pick<RecurringPayment, "status" | "direction" | "currency" | "amountMinor" | "sourceTransactionId" | "counterpartyName">,
): PayNowRoute | null {
  if (p.status !== "active" || p.direction !== "out" || p.currency !== "RWF") return null;
  const amount = Number.isSafeInteger(p.amountMinor) && p.amountMinor > 0 ? String(p.amountMinor) : "";
  if (p.sourceTransactionId) return { pathname: "/pay-again", params: { txn: p.sourceTransactionId, amount } };
  const name = p.counterpartyName?.trim();
  return { pathname: "/pay-new", params: { type: "pay_person", amount, ...(name ? { name } : {}) } };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Marked paid for 20 Nov: a matching payment went out." when an arriving payment settled it; else null. */
export function matchedText(
  p: Pick<RecurringPayment, "settledByMatch" | "lastSettledOn" | "direction">,
  today: string,
): string | null {
  if (!p.settledByMatch || !p.lastSettledOn || !/^\d{4}-\d{2}-\d{2}$/.test(p.lastSettledOn)) return null;
  const [y, m, day] = p.lastSettledOn.split("-").map(Number);
  const date = `${day} ${MONTHS[m - 1]}${today.slice(0, 4) === String(y) ? "" : ` ${y}`}`;
  return p.direction === "in"
    ? `Marked received for ${date}: a matching payment came in.`
    : `Marked paid for ${date}: a matching payment went out.`;
}

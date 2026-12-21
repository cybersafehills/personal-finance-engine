import { isCurrency } from "../../../../web/shared/financial";
import { dueState, monthlyEquivalentMinor, type Schedule } from "../../../../web/shared/recurrence";
import { getMessages } from "@/i18n/messages";
import { dayNumber, kigaliDateKey, monthShort } from "@/lib/kigali-time";
import { formatMoney } from "@/lib/money";

import type { RecurringPayment } from "./queries";

/** Kigali's date today, YYYY-MM-DD. */
export function kigaliToday(now: Date = new Date()): string {
  return kigaliDateKey(now.toISOString());
}

const words = () => getMessages().recurring;

/** "5 Jan" / "5 janv.", with the year when it isn't this one. */
export function shortDate(iso: string, today?: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${dayNumber(d)} ${monthShort(m - 1)}${today && today.slice(0, 4) !== String(y) ? ` ${y}` : ""}`;
}

/** "RWF 150,000" / "150 000 RWF", "About …" when it varies; a plain fallback for an unknown currency. */
export function recurringAmount(p: Pick<RecurringPayment, "amountMinor" | "currency" | "amountVaries">): string {
  const money = isCurrency(p.currency) ? formatMoney(BigInt(p.amountMinor), p.currency) : `${p.currency} ${p.amountMinor}`;
  return p.amountVaries ? words().about(money) : money;
}

/** "Due tomorrow", "3 days late", "Expected 5 Jan"; the phone's version of web/shared dueText. */
export function dueLabel(nextDue: string, today: string, direction: "out" | "in" = "out"): string {
  const w = words().due;
  const { state, days } = dueState(nextDue, today);
  if (state === "overdue") return w.late(-days);
  if (state === "today") return w.today(direction);
  if (state === "tomorrow") return w.tomorrow(direction);
  if (state === "soon") return w.inDays(days, direction);
  return w.on(shortDate(nextDue), direction);
}

/** "Every month on the 5th" / "Chaque mois le 5"; the phone's version of web/shared scheduleLabel. */
export function scheduleText(s: Schedule): string {
  const w = words().schedule;
  const [y, m, d] = s.anchorDate.split("-").map(Number);
  if (s.cadence === "weekly") return w.weekly(s.intervalCount, w.weekdays[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]);
  if (s.cadence === "monthly") return w.monthly(s.intervalCount, d);
  return w.yearly(s.intervalCount, `${dayNumber(d)} ${monthShort(m - 1)}`);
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
  const out = t.outMinor > 0n ? formatMoney(t.outMinor, t.currency) : null;
  const incoming = t.inMinor > 0n ? formatMoney(t.inMinor, t.currency) : null;
  return out || incoming ? words().monthly(out, incoming) : null;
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

/** "Marked paid for 20 Nov: a matching payment went out." when an arriving payment settled it; else null. */
export function matchedText(
  p: Pick<RecurringPayment, "settledByMatch" | "lastSettledOn" | "direction">,
  today: string,
): string | null {
  if (!p.settledByMatch || !p.lastSettledOn || !/^\d{4}-\d{2}-\d{2}$/.test(p.lastSettledOn)) return null;
  return words().matched(shortDate(p.lastSettledOn, today), p.direction);
}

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

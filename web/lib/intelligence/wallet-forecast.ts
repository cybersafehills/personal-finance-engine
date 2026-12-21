// One wallet's (or one pot of money's) cash-flow forecast, built from its own
// transactions. PURE (imports only other pure modules) so it is unit-tested.
//
// Wallets are separate accounts with separate accounting, so the forecast is
// built per wallet: that wallet's balance, that wallet's recurring payments,
// that wallet's everyday spending and typical income. Nothing from another
// wallet leaks in.

import { kigaliDateKey } from "../kigali-time.ts";
import { addDays, daysBetween, nextDueAfter, type Schedule } from "../../shared/recurrence.ts";
import { lastNCompleteMonthKeys } from "../budget-math.ts";
import {
  detectRecurringPatterns,
  findMissingRecurringPayments,
  type RecurringCandidateTransaction,
  type RecurringPattern,
} from "../recurring-payments.ts";
import {
  type CashFlowForecast,
  computeCashFlowForecast,
  type ScheduledMovement,
} from "./cash-flow-forecast.ts";
import {
  type DailyRates,
  estimateDailyRates,
  type RateTxn,
} from "./run-rate.ts";

export type ForecastTxn = {
  id: string;
  direction: string;
  settled: boolean;
  counterpartyName: string | null;
  category: string | null;
  /** Positive minor units that moved (fee included for money out). */
  amountMinor: number;
  occurredAt: string;
};

export type DueBillInput = { totalMinor: number; dueDate: string };

/**
 * A recurring payment the person declared (Recurring payments). It is what they
 * told us, so it beats a pattern guessed from history: it goes in as a dated,
 * high-confidence item, and its payee's past payments leave the everyday rates
 * (otherwise the same rent or salary would be counted twice).
 */
export type DeclaredRecurring = Schedule & {
  name: string;
  direction: "out" | "in";
  /** Positive minor units. */
  amountMinor: number;
  nextDueDate: string;
  endsOn: string | null;
  /**
   * Who it is paid to or from, as transactions name them: the name typed on it
   * and the name on the transaction it was made from. Empty when unknown.
   */
  payeeNames: readonly string[];
};

const payeeKey = (name: string) => name.trim().toLowerCase();

/** Within 15% of each other (a usage bill varies a little). */
function near(a: number, b: number): boolean {
  const larger = Math.max(Math.abs(a), Math.abs(b));
  return larger === 0 || Math.abs(Math.abs(a) - Math.abs(b)) * 100 <= larger * 15;
}

export type WalletForecastInput = {
  /** null = no trusted balance, so only the recurring list is returned. */
  balanceMinor: number | null;
  currency: string;
  txns: readonly ForecastTxn[];
  dueBills: readonly DueBillInput[];
  /** Declared recurring payments for this wallet (RWF, active). */
  declared?: readonly DeclaredRecurring[];
  nowMs: number;
  /** True when the read hit its row cap, so older rows may be missing. */
  truncated: boolean;
  horizonDays?: number;
  historyMonths?: number;
  windowDays?: number;
};

export type WalletForecast = {
  recurring: RecurringPattern[];
  rates: DailyRates;
  forecast: CashFlowForecast | null;
};

function daysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function buildWalletForecast(i: WalletForecastInput): WalletForecast {
  const horizon = i.horizonDays ?? 30;
  const todayKey = kigaliDateKey(new Date(i.nowMs).toISOString());
  const todayMonthKey = todayKey.slice(0, 7);
  const todayDay = Number(todayKey.slice(8, 10));
  const completeMonths = lastNCompleteMonthKeys(
    todayMonthKey,
    i.historyMonths ?? 4,
  );

  const settledOut = i.txns.filter(
    (t) => t.direction === "out" && t.settled && t.counterpartyName != null,
  );
  const candidates: RecurringCandidateTransaction[] = settledOut.map((t) => {
    const dayKey = kigaliDateKey(t.occurredAt);
    return {
      counterpartyKey: t.counterpartyName!.trim().toLowerCase(),
      category: t.category,
      amountMinor: BigInt(t.amountMinor),
      monthKey: dayKey.slice(0, 7),
      dayOfMonth: Number(dayKey.slice(8, 10)),
    };
  });
  const declared = i.declared ?? [];
  // The same payment as a declared one: same payee, same way, about the same amount.
  const isDeclared = (name: string | null, direction: string, amountMinor: number) =>
    name !== null && declared.some((d) =>
      d.direction === direction && near(d.amountMinor, amountMinor) &&
      d.payeeNames.some((n) => payeeKey(n) === payeeKey(name))
    );
  // A monthly one typed by hand has no payee: the guessed pattern on about the
  // same day of the month, for about the same amount, is taken to be it.
  const isUnnamedDeclared = (p: RecurringPattern) =>
    declared.some((d) =>
      d.payeeNames.length === 0 && d.direction === "out" && d.cadence === "monthly" &&
      near(d.amountMinor, Number(p.typicalAmountMinor)) &&
      Math.abs(Number(d.nextDueDate.slice(8, 10)) - p.typicalDayOfMonth) <= 3
    );
  // A payment the person declared is not guessed at as well.
  const recurring = detectRecurringPatterns(candidates, completeMonths)
    .filter((p) => !isDeclared(p.counterpartyKey, "out", Number(p.typicalAmountMinor)) && !isUnnamedDeclared(p));
  const recurringKeys = new Set(
    recurring.map((p) => `${p.counterpartyKey}::${p.category ?? ""}`),
  );

  const rateTxns: RateTxn[] = i.txns
    .filter((t) => t.settled && (t.direction === "in" || t.direction === "out"))
    // Declared payments (rent out, salary in) are scheduled below, so their
    // payee's history is not everyday spending or typical income.
    .filter((t) => !isDeclared(t.counterpartyName, t.direction, t.amountMinor))
    .map((t) => ({
      id: t.id,
      direction: t.direction as "in" | "out",
      amountMinor: t.amountMinor,
      occurredAt: t.occurredAt,
      recurringKey: t.counterpartyName
        ? `${t.counterpartyName.trim().toLowerCase()}::${t.category ?? ""}`
        : null,
    }));
  const rates = estimateDailyRates(rateTxns, {
    windowDays: i.windowDays ?? 90,
    nowMs: i.nowMs,
    linked: new Set<string>(), // own-transfer legs are already removed by the caller
    recurringKeys,
    truncated: i.truncated,
  });

  if (i.balanceMinor === null) return { recurring, rates, forecast: null };

  const dim = daysInMonth(todayMonthKey);
  // Already paid this month (often a few days early): the balance reflects it, so the next one is next
  // month's. Counting it again would take the same rent out twice.
  const thisMonth = candidates.filter((c) => c.monthKey === todayMonthKey);
  const paidThisMonth = (p: RecurringPattern) =>
    findMissingRecurringPayments([p], thisMonth, Infinity).length === 0;
  const scheduled: ScheduledMovement[] = recurring.map(
    (p): ScheduledMovement => {
      const rawOffset = p.typicalDayOfMonth - todayDay;
      return {
        label: p.counterpartyKey.replace(/\b\w/g, (c) => c.toUpperCase()),
        dayOffset: rawOffset >= 0 && !paidThisMonth(p)
          ? rawOffset
          : rawOffset + dim,
        amountMinor: -Number(p.typicalAmountMinor),
        kind: "recurring_outflow",
        confidence: p.monthsSeen >= 3 ? "high" : "medium",
      };
    },
  );
  const lastDay = addDays(todayKey, horizon);
  for (const d of declared) {
    if (!(d.amountMinor > 0)) continue;
    // Every due date in the horizon. One already late and not yet marked paid is
    // still owed, so it counts today.
    let due = d.nextDueDate;
    for (let n = 0; n < 400 && due <= lastDay && (d.endsOn === null || due <= d.endsOn); n++) {
      scheduled.push({
        label: d.name,
        dayOffset: Math.max(0, daysBetween(todayKey, due)),
        amountMinor: d.direction === "in" ? d.amountMinor : -d.amountMinor,
        kind: d.direction === "in" ? "recurring_inflow" : "recurring_outflow",
        confidence: "high",
      });
      due = nextDueAfter(d, due);
    }
  }
  for (const bill of i.dueBills) {
    const dueKey = kigaliDateKey(`${bill.dueDate}T12:00:00Z`);
    const dayOffset = Math.round(
      (Date.parse(`${dueKey}T00:00:00Z`) -
        Date.parse(`${todayKey}T00:00:00Z`)) / 86_400_000,
    );
    if (dayOffset < 0 || dayOffset > horizon) continue;
    scheduled.push({
      label: "Bill due",
      dayOffset,
      amountMinor: -Math.abs(bill.totalMinor),
      kind: "bill_due",
      confidence: "high",
    });
  }

  const forecast = computeCashFlowForecast({
    currentBalanceMinor: i.balanceMinor,
    currency: i.currency,
    horizonDays: horizon,
    scheduled,
    estimatedDailyDiscretionaryMinor: rates.dailyOutMinor,
    estimatedDailyInflowMinor: rates.dailyInMinor,
  });
  if (rates.windfallCount > 0) {
    forecast.basis.push(
      `${rates.windfallCount} unusually large receipt${
        rates.windfallCount === 1 ? " was" : "s were"
      } left out of the money-in estimate, because one-offs are not income you can plan on.`,
    );
  }
  return { recurring, rates, forecast };
}

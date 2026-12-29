// What a daily report says about the days before it: the 7-day averages, the
// month so far, and the run of days that ended lower. Worked out from the
// transactions themselves, never from earlier reports: a day whose report was
// not made still happened. Pure, so `deno test` can check it.

import { computeFinancialSnapshot, type ReportTransactionFact } from "./report-math.ts";
import { shiftDateKey, zonedDateKey } from "./report-period.ts";

export const ROLLING_AVERAGE_WINDOW_DAYS = 7;
export const NEGATIVE_CASHFLOW_LOOKBACK_DAYS = 14;

/** The earliest day `summarizeReportHistory` needs. */
export function historyStartKey(dateKey: string): string {
  const monthStart = `${dateKey.slice(0, 7)}-01`;
  const lookback = shiftDateKey(dateKey, -NEGATIVE_CASHFLOW_LOOKBACK_DAYS);
  return monthStart < lookback ? monthStart : lookback;
}

export type ReportHistory = {
  /** Per calendar day, quiet days included. Null when nothing was recorded before this day. */
  averages: {
    spentRwf: number;
    receivedRwf: number;
    feesRwf: number;
    transactionCount: number;
  } | null;
  /** From the first of the month to the end of the report's day. */
  monthToDateSpentRwf: number;
  /** Days in a row, this one included, that ended lower than they began. */
  consecutiveNegativeDays: number;
};

/**
 * `transactions` must cover historyStartKey(dateKey) to the end of `dateKey`.
 * `firstActivityKey` is the day of the oldest transaction there is: days before
 * it are not counted as days without spending.
 */
export function summarizeReportHistory(input: {
  transactions: ReportTransactionFact[];
  dateKey: string;
  timezone: string;
  firstActivityKey: string | null;
}): ReportHistory {
  const { dateKey, timezone, firstActivityKey } = input;
  const byDay = new Map<string, ReportTransactionFact[]>();
  for (const t of input.transactions) {
    const key = zonedDateKey(new Date(t.occurredAt), timezone);
    byDay.set(key, [...(byDay.get(key) ?? []), t]);
  }
  const between = (from: string, to: string) => {
    const rows = [...byDay].filter(([key]) => key >= from && key <= to).flatMap(([, day]) => day);
    return computeFinancialSnapshot(rows, null, null);
  };

  const windowStart = shiftDateKey(dateKey, -ROLLING_AVERAGE_WINDOW_DAYS);
  let days = 0;
  for (let i = 1; i <= ROLLING_AVERAGE_WINDOW_DAYS; i++) {
    if (firstActivityKey !== null && shiftDateKey(dateKey, -i) >= firstActivityKey) days += 1;
  }
  const window = between(windowStart, shiftDateKey(dateKey, -1));

  let consecutiveNegativeDays = 0;
  while (consecutiveNegativeDays <= NEGATIVE_CASHFLOW_LOOKBACK_DAYS) {
    const day = shiftDateKey(dateKey, -consecutiveNegativeDays);
    if (between(day, day).netMovementRwf >= 0) break;
    consecutiveNegativeDays += 1;
  }

  return {
    averages: days === 0 ? null : {
      spentRwf: window.moneySpentRwf / days,
      receivedRwf: window.moneyReceivedRwf / days,
      feesRwf: window.feesRwf / days,
      transactionCount: window.transactionCount / days,
    },
    monthToDateSpentRwf: between(`${dateKey.slice(0, 7)}-01`, dateKey).moneySpentRwf,
    consecutiveNegativeDays,
  };
}

// The Period filter on the Transactions list: the phone's "7 days", "30 days" and
// "This month". Pure: the month boundary is Kigali time (UTC+2, no daylight saving).

export const TRANSACTION_PERIODS = [
  { value: "", label: "All time" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "month", label: "This month" },
] as const;

export type TransactionPeriod = "7d" | "30d" | "month";

export function parseTransactionPeriod(value: unknown): TransactionPeriod | undefined {
  return value === "7d" || value === "30d" || value === "month" ? value : undefined;
}

const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The ISO instant the period starts at, as of `now`. */
export function periodStartIso(period: TransactionPeriod, now: Date): string {
  if (period === "7d") return new Date(now.getTime() - 7 * DAY_MS).toISOString();
  if (period === "30d") return new Date(now.getTime() - 30 * DAY_MS).toISOString();
  const kigali = new Date(now.getTime() + KIGALI_OFFSET_MS);
  return new Date(Date.UTC(kigali.getUTCFullYear(), kigali.getUTCMonth(), 1) - KIGALI_OFFSET_MS).toISOString();
}

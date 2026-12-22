// Which weekly and monthly summaries are due, and what they say. Pure, so
// `deno test web/lib` covers it; period-summary.ts does the reading and sending.
import { localMidnightUtc, shiftDateKey, zonedDateKey } from "./report-period.ts";

export type SummaryKind = "weekly" | "monthly";
export type SummaryPeriod = {
  kind: SummaryKind;
  /** First local day covered, "YYYY-MM-DD". */
  startKey: string;
  startUtc: Date;
  /** Exclusive. */
  endUtc: Date;
};

/** A missed run can still send for this many days after the period ends. */
export const CATCH_UP_DAYS = 3;

/** The last full Monday-to-Sunday week and calendar month, while they are still news. */
export function dueSummaryPeriods(now: Date, timeZone: string): SummaryPeriod[] {
  const today = zonedDateKey(now, timeZone);
  const daysSinceMonday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const dayOfMonth = Number(today.slice(8));
  const periods: SummaryPeriod[] = [];
  const add = (kind: SummaryKind, startKey: string, endKey: string) =>
    periods.push({
      kind,
      startKey,
      startUtc: localMidnightUtc(startKey, timeZone),
      endUtc: localMidnightUtc(endKey, timeZone),
    });
  if (daysSinceMonday < CATCH_UP_DAYS) {
    const monday = shiftDateKey(today, -daysSinceMonday);
    add("weekly", shiftDateKey(monday, -7), monday);
  }
  if (dayOfMonth <= CATCH_UP_DAYS) {
    const first = `${today.slice(0, 7)}-01`;
    add("monthly", `${shiftDateKey(first, -1).slice(0, 7)}-01`, first);
  }
  return periods;
}

const rwf = (amount: number) => `RWF ${Math.round(amount).toLocaleString("en-US")}`;

/** `spaceName` is null for a personal Space. */
export function summaryText(
  period: Pick<SummaryPeriod, "kind" | "startKey">,
  totals: { moneyReceivedRwf: number; moneySpentRwf: number },
  spaceName: string | null,
): { title: string; body: string } {
  const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" })
    .format(new Date(`${period.startKey}T00:00:00Z`));
  const what = period.kind === "weekly" ? "Your week in money" : `Your ${month} in money`;
  return {
    title: spaceName ? `${what}: ${spaceName}` : what,
    body: `${rwf(totals.moneyReceivedRwf)} came in and ${rwf(totals.moneySpentRwf)} went out, fees included.`,
  };
}

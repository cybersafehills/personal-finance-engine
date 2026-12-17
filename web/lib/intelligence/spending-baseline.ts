import { kigaliDateKey } from "../kigali-time.ts";

// This month's spending against the same days of earlier months. PURE.

export type SpendingBaseline = {
  thisMonthToDateRwf: number;
  baselineToSameDayRwf: number;
  changePercent: number | null;
  direction: "above" | "below" | "in_line";
  monthsCompared: number;
  basis: string[];
};

type BaselineTxn = {
  direction: string;
  counterpartyName: string | null;
  amountMinor: number;
  occurredAt: string;
};

const MIN_MONTHS = 2;
/** Records that start this early in a month still count as covering it. */
const START_GRACE_DAYS = 7;

/**
 * Only months the records cover are averaged. A month before someone started
 * recording is unknown, not zero: counting it as zero told new customers they
 * were overspending. Null when fewer than two months can be compared.
 */
export function spendingBaseline(
  txns: readonly BaselineTxn[],
  o: { completeMonths: readonly string[]; todayKey: string },
): SpendingBaseline | null {
  const todayMonth = o.todayKey.slice(0, 7);
  const todayDay = Number(o.todayKey.slice(8, 10));
  const dated = txns.map((t) => ({ t, key: kigaliDateKey(t.occurredAt) }));
  const first = dated.reduce<string | null>(
    (min, { key }) => min === null || key < min ? key : min,
    null,
  );
  if (first === null) return null;
  const graceDay = String(START_GRACE_DAYS).padStart(2, "0");
  const months = o.completeMonths.filter((month) => first <= `${month}-${graceDay}`);
  if (months.length < MIN_MONTHS) return null;

  const spent = (month: string) =>
    dated
      .filter(({ t, key }) =>
        t.direction === "out" && t.counterpartyName !== null &&
        key.slice(0, 7) === month && Number(key.slice(8, 10)) <= todayDay
      )
      .reduce((sum, { t }) => sum + t.amountMinor, 0);

  const thisMonth = spent(todayMonth);
  const usual = months.reduce((sum, month) => sum + spent(month), 0) /
    months.length;
  const changePercent = usual > 0
    ? Math.round(((thisMonth - usual) / usual) * 100)
    : null;

  return {
    thisMonthToDateRwf: thisMonth,
    baselineToSameDayRwf: Math.round(usual),
    changePercent,
    direction: changePercent === null
      ? "in_line"
      : changePercent >= 10
      ? "above"
      : changePercent <= -10
      ? "below"
      : "in_line",
    monthsCompared: months.length,
    basis: [
      `Your spending so far this month, through day ${todayDay}.`,
      `Compared with the same first ${todayDay} days of your last ${months.length} complete months.`,
      `"Above" / "below" is a change of at least 10%.`,
    ],
  };
}

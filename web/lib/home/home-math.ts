// Arithmetic behind Home's spending breakdown and cash-flow charts. Mirrors the
// mobile app (oneledger-mobile/src/features/home). PURE: amounts are bigint
// minor units, days are Africa/Kigali calendar days.

import { kigaliDateKey, kigaliDayBoundsUtc } from "../kigali-time.ts";
import type { Granularity, TrendBucket } from "../insights/insights-math.ts";

export type TrendWindow = { from: string; to: string; granularity: Granularity };

const DAY = 86_400_000;
export const TREND_MONTH_CHOICES = [1, 3, 6, 12] as const;
export type TrendMonths = (typeof TREND_MONTH_CHOICES)[number];

function granularityFor(days: number): Granularity {
  return days <= 45 ? "day" : days <= 120 ? "week" : "month";
}

/** Start (Kigali midnight, 1st) of the month `back` months before `now`'s month. */
export function monthStartIso(now: Date, back = 0): string {
  const [y, m] = kigaliDateKey(now.toISOString()).split("-").map(Number);
  const key = new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10);
  return kigaliDayBoundsUtc(key).startUtc.toISOString();
}

export function monthsWindow(months: TrendMonths, now: Date): TrendWindow {
  const from = monthStartIso(now, months - 1);
  const to = now.toISOString();
  return { from, to, granularity: granularityFor((Date.parse(to) - Date.parse(from)) / DAY) };
}

function isDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const d = new Date(`${key}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === key;
}

/** Custom dates, or the reason they can't be used. */
export function customWindow(
  from: string,
  to: string,
  now: Date,
): { ok: true; window: TrendWindow } | { ok: false; error: string } {
  if (!isDateKey(from) || !isDateKey(to) || from > to) {
    return { ok: false, error: "Enter a start date on or before the end date." };
  }
  if (to > kigaliDateKey(now.toISOString())) {
    return { ok: false, error: "Choose an end date on or before today." };
  }
  const start = kigaliDayBoundsUtc(from).startUtc.toISOString();
  const end = new Date(
    Math.min(kigaliDayBoundsUtc(to).endUtc.getTime() + 1, now.getTime()),
  ).toISOString();
  const days = (Date.parse(end) - Date.parse(start)) / DAY;
  if (days <= 0 || days > 400) return { ok: false, error: "Choose a range of up to 400 days." };
  return { ok: true, window: { from: start, to: end, granularity: granularityFor(days) } };
}

/** Every bucket in the window, with zeros where nothing happened. */
export function fillTrendWindow(points: readonly TrendBucket[], window: TrendWindow): TrendBucket[] {
  const first = kigaliDateKey(window.from);
  const last = kigaliDateKey(new Date(Date.parse(window.to) - 1).toISOString());
  const cursor = new Date(`${first}T00:00:00Z`);
  if (window.granularity === "month") cursor.setUTCDate(1);
  if (window.granularity === "week") {
    cursor.setUTCDate(cursor.getUTCDate() - ((cursor.getUTCDay() + 6) % 7));
  }
  const byKey = new Map(points.map((p) => [p.bucketStart, p]));
  const rows: TrendBucket[] = [];
  for (let i = 0; i < 402; i++) {
    const key = cursor.toISOString().slice(0, 10);
    if (key > last) break;
    rows.push(byKey.get(key) ?? { bucketStart: key, moneyInMinor: 0n, moneyOutMinor: 0n, netMinor: 0n });
    if (window.granularity === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + (window.granularity === "week" ? 7 : 1));
  }
  return rows;
}

/** Share of received money that was not spent, in percent. null when nothing came in. */
export function retainedPercent(income: bigint, expense: bigint): number | null {
  return income <= 0n ? null : Number(((income - expense) * 10000n) / income) / 100;
}

export type Slice = { label: string; amountMinor: bigint; category: string | null; share: number };

/**
 * The donut's slices: the three biggest categories and "Other". `negative` means
 * refunds pushed a category below zero, so shares would mislead and the caller
 * lists the rows instead.
 */
export function spendingSlices(
  rows: readonly { category: string; amountMinor: bigint }[],
): { negative: boolean; slices: Slice[] } {
  const sorted = rows.filter((r) => r.amountMinor !== 0n)
    .sort((a, b) => (a.amountMinor > b.amountMinor ? -1 : a.amountMinor < b.amountMinor ? 1 : 0));
  const negative = sorted.some((r) => r.amountMinor < 0n);
  const grouped: { label: string; amountMinor: bigint; category: string | null }[] =
    !negative && sorted.length > 4
      ? [
        ...sorted.slice(0, 3).map((r) => ({ label: r.category, amountMinor: r.amountMinor, category: r.category })),
        { label: "Other", amountMinor: sorted.slice(3).reduce((s, r) => s + r.amountMinor, 0n), category: null },
      ]
      : sorted.map((r) => ({ label: r.category, amountMinor: r.amountMinor, category: r.category }));
  const sum = grouped.reduce((s, r) => s + r.amountMinor, 0n);
  return {
    negative,
    slices: grouped.map((r) => ({
      ...r,
      share: !negative && sum > 0n ? Number((r.amountMinor * 10000n) / sum) / 100 : 0,
    })),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function bucketLabel(bucketStart: string, granularity: Granularity): string {
  const [, m, d] = bucketStart.split("-").map(Number);
  return granularity === "month" ? MONTHS[m - 1] : `${d} ${MONTHS[m - 1]}`;
}

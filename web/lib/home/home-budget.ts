// Home's budget ring, budget forecast card and monthly-report banner, as in the
// mobile app. PURE (types only) so it is unit-tested with `deno test`.

import type { AllocationStatus } from "../budget-math.ts";
import { budgetPeriodState } from "../budget-period.ts";

export const HOME_BUDGET_STATUS: Record<
  AllocationStatus,
  { label: string; variant: "positive" | "attention" | "neutral" }
> = {
  healthy: { label: "On track", variant: "positive" },
  watch: { label: "Approaching limit", variant: "attention" },
  at_risk: { label: "Near limit", variant: "attention" },
  exceeded: { label: "Over budget", variant: "attention" },
  insufficient_data: { label: "Not enough data", variant: "neutral" },
};

/**
 * The active budget Home talks about: one covering today when there is one,
 * otherwise the first active one (so an ended month can still be rolled over).
 * `budgets` is newest period first.
 */
export function pickHomeBudget<
  T extends { status: string; period_start: string; period_end: string },
>(budgets: readonly T[], todayKey: string): T | undefined {
  const active = budgets.filter((b) => b.status === "active");
  return active.find((b) =>
    budgetPeriodState(b.period_start, b.period_end, todayKey) === "current"
  ) ?? active[0];
}

/** The end-of-period forecast, only when every allocation has one. */
export function totalProjected(
  allocations: readonly { projectedMinor: number | null }[],
): number | null {
  if (allocations.length === 0) return null;
  let sum = 0;
  for (const a of allocations) {
    if (a.projectedMinor === null) return null;
    sum += a.projectedMinor;
  }
  return sum;
}

export function daysLeftLabel(days: number | null): string | null {
  if (days === null) return null;
  if (days === 0) return "Last day";
  return days === 1 ? "1 day left" : `${days} days left`;
}

export type RingTone = "ok" | "watch" | "over";

export type RingState = {
  /** Whole percent used, written in the ring; null = show the target icon. */
  percent: string | null;
  /** 0-1 of the circle to draw. */
  fraction: number;
  tone: RingTone;
};

export function budgetRingState(
  percentUsed: number | null,
  worstStatus: AllocationStatus,
  hidden: boolean,
): RingState {
  if (hidden || percentUsed === null) {
    return { percent: null, fraction: 0, tone: "ok" };
  }
  const whole = Math.round(percentUsed);
  const tone: RingTone = worstStatus === "exceeded" || whole > 100
    ? "over"
    : worstStatus === "watch" || worstStatus === "at_risk"
    ? "watch"
    : "ok";
  return {
    percent: whole > 999 ? "999+%" : `${whole}%`,
    fraction: Math.max(0, Math.min(1, whole / 100)),
    tone,
  };
}

const DAY_MS = 86_400_000;
const REPORT_FRESH_DAYS = 45;

/**
 * A statement one month long (weekly and quarterly ones are left out) that was
 * generated recently. `period_end` is the exclusive end instant.
 */
export function isRecentMonthlyStatement(
  row: { period_start: string; period_end: string; generated_at: string | null },
  nowMs: number,
): boolean {
  const span = (Date.parse(row.period_end) - Date.parse(row.period_start)) /
    DAY_MS;
  const age = row.generated_at
    ? (nowMs - Date.parse(row.generated_at)) / DAY_MS
    : NaN;
  return span >= 26.9 && span <= 32 && age >= 0 && age <= REPORT_FRESH_DAYS;
}

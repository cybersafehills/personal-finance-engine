import { getMessages } from "@/i18n/messages";
import { dayNumber, monthShort } from "@/lib/kigali-time";

import type { AllocationStatus, Budget, BudgetAllocation } from "./types";

export type StatusDisplay = { label: string; variant: "positive" | "neutral" | "attention" };

const STATUS_VARIANT: Record<AllocationStatus, StatusDisplay["variant"]> = {
  healthy: "positive",
  watch: "attention",
  at_risk: "attention",
  exceeded: "attention",
  insufficient_data: "neutral",
};

export function statusDisplay(status: AllocationStatus): StatusDisplay {
  return { label: getMessages().planning.budgets.statuses[status], variant: STATUS_VARIANT[status] };
}

const SEVERITY_RANK: Record<AllocationStatus, number> = {
  insufficient_data: 0,
  healthy: 1,
  watch: 2,
  at_risk: 3,
  exceeded: 4,
};

/** The most worrying status across allocations (same ordering the web uses). */
export function worstStatus(allocations: readonly BudgetAllocation[]): AllocationStatus {
  return allocations.reduce<AllocationStatus>(
    (worst, a) => (SEVERITY_RANK[a.status] > SEVERITY_RANK[worst] ? a.status : worst),
    "insufficient_data",
  );
}

/** Bar fill 0-1. A target of 0 with spending against it shows as full. */
export function barFraction(a: Pick<BudgetAllocation, "percentConsumed" | "actualMinor">): number {
  if (a.percentConsumed === null) return a.actualMinor > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, a.percentConsumed / 100));
}

/** The budgets running on a Kigali day, newest first. The first is the one Home shows. */
export function budgetsOn(budgets: readonly Budget[], day: string): Budget[] {
  return budgets
    .filter((b) => b.periodStart <= day && b.periodEnd >= day)
    .sort((a, b) => b.periodStart.localeCompare(a.periodStart) || a.id.localeCompare(b.id));
}

export function totals(allocations: readonly BudgetAllocation[]) {
  const targetMinor = allocations.reduce((s, a) => s + a.targetMinor, 0);
  const actualMinor = allocations.reduce((s, a) => s + a.actualMinor, 0);
  return {
    targetMinor,
    actualMinor,
    remainingMinor: targetMinor - actualMinor,
    percentUsed: targetMinor > 0 ? (actualMinor / targetMinor) * 100 : null,
  };
}

function dayMonth(dateKey: string): string {
  const [, month, day] = dateKey.split("-");
  return `${dayNumber(Number(day))} ${monthShort(Number(month) - 1)}`.trim();
}

/** "1 Nov – 30 Nov" (the year only when the period crosses years). */
export function periodLabel(startKey: string, endKey: string): string {
  const sameYear = startKey.slice(0, 4) === endKey.slice(0, 4);
  return sameYear
    ? `${dayMonth(startKey)} – ${dayMonth(endKey)}`
    : `${dayMonth(startKey)} ${startKey.slice(0, 4)} – ${dayMonth(endKey)} ${endKey.slice(0, 4)}`;
}

/** "62% of the period has passed", or null outside the period. */
export function paceLabel(elapsedFraction: number | null): string | null {
  if (elapsedFraction === null) return null;
  return getMessages().planning.budgets.elapsed(Math.round(elapsedFraction * 100));
}

"use client";

import type { DashboardBudgetSummary } from "../../lib/queries";
import { daysLeftLabel, HOME_BUDGET_STATUS } from "../../lib/home/home-budget";
import { formatMoney, isSupportedCurrency } from "../../lib/money";
import { Badge } from "../Badge";
import { formatCalendarDate } from "../BudgetStatusBadge";
import { usePrivacy } from "../PrivacyProvider";
import { HomeSection } from "./HomeSection";

/**
 * Where the current budget stands and where it is heading. Amounts and the
 * progress bar are hidden in full privacy mode; the status and day count carry
 * no money, so they stay.
 */
export function BudgetForecast({ budget }: { budget: DashboardBudgetSummary | null }) {
  const { isDashboardMasked } = usePrivacy();
  const current = budget?.isCurrent && isSupportedCurrency(budget.currency) ? budget : null;

  if (!current) {
    return (
      <HomeSection title="Budget forecast" action={{ href: "/budgets", label: "View budgets" }}>
        <p className="text-sm text-text-muted">
          No budget covers today. Set one up to see where your spending is heading.
        </p>
      </HomeSection>
    );
  }

  const currency = current.currency as Parameters<typeof formatMoney>[1];
  const money = (minor: number) =>
    isDashboardMasked ? "••••••" : formatMoney(BigInt(minor), currency);
  const status = HOME_BUDGET_STATUS[current.worstStatus];
  const daysLeft = daysLeftLabel(current.daysRemainingInPeriod);
  const percent = current.percentUsed === null
    ? null
    : Math.round(Math.min(100, Math.max(0, current.percentUsed)));

  return (
    <HomeSection title="Budget forecast" action={{ href: `/budgets/${current.budgetId}`, label: "View budget" }}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-text-muted">
          <span className="font-medium text-text-primary">{current.budgetName}</span>
          {" · "}
          {formatCalendarDate(current.periodStart)} – {formatCalendarDate(current.periodEnd)}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant={status.variant}>{status.label}</Badge>
          {daysLeft && <p className="text-xs text-text-muted">{daysLeft}</p>}
        </div>
        {percent !== null && !isDashboardMasked && (
          <div
            role="progressbar"
            aria-label="Budget used"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-1.5 w-full overflow-hidden rounded-full bg-background"
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
          </div>
        )}
        {isDashboardMasked && <p className="sr-only">Amounts hidden</p>}
        <dl className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <dt className="text-xs text-text-muted">
              {current.remainingMinor < 0 ? "Over by" : "Remaining"}
            </dt>
            <dd className="mt-0.5 break-words text-base font-semibold tabular-nums text-text-primary">
              {money(Math.abs(current.remainingMinor))}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-text-muted">Projected at period end</dt>
            <dd className="mt-0.5 break-words text-base font-semibold tabular-nums text-text-primary">
              {current.projectedMinor === null ? "Not enough data" : money(current.projectedMinor)}
            </dd>
          </div>
        </dl>
        <p className="text-xs text-text-muted">
          {money(current.totalActualMinor)} used of {money(current.totalTargetMinor)}
          {current.currentPlanCount > 1 && ` · ${current.currentPlanCount} active plans`}
        </p>
        {current.uncategorizedCount > 0 && (
          <p className="text-xs text-attention">Some transactions still need a budget category.</p>
        )}
      </div>
    </HomeSection>
  );
}

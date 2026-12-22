import { getWorkspacePlanState } from "../../lib/entitlements/gate";
import { getActiveWorkspaceId } from "../../lib/queries";
import Link from "next/link";
import { getBudgets, getGoals, type GoalRow } from "../../lib/queries";
import { PlanGoals } from "../../components/plan/PlanGoals";
import { PageHeader } from "../../components/PageHeader";
import { EmptyState } from "../../components/EmptyState";
import { BudgetStatusBadge, formatCalendarDate } from "../../components/BudgetStatusBadge";
import { formatMoney, isSupportedCurrency } from "../../lib/money";
import { BudgetEndedCard } from "../../components/BudgetEndedCard";
import { budgetPeriodState, monthPeriodFor } from "../../lib/budget-period";
import { kigaliDateKey } from "../../lib/kigali-time";
import { limitState } from "../../shared/plan-gate.ts";
import { PRICING_POLICY, publicPlanForStored } from "../../shared/pricing-policy.ts";
import { Sensitive } from "../../components/Sensitive";
import { PlanRecurring } from "../../components/plan/PlanRecurring";
import { isRecurringPaymentsEnabled } from "../../lib/recurring/gate";
import { kigaliToday, loadRecurring } from "../../lib/recurring/data";
import type { RecurringRow } from "../../lib/recurring/recurring-display";
import { supabaseSession } from "../../lib/supabase-session-server";

export const dynamic = "force-dynamic";

export default async function BudgetsPage() {
  const plan = await getWorkspacePlanState(await getActiveWorkspaceId());
  const upgradeRequired = plan.fourPlanEnabled && plan.plan === "free";
  const [budgets, goals] = await Promise.all([
    getBudgets(),
    // A goals failure must not take the budgets list down with it.
    getGoals().catch((): GoalRow[] | null => null),
  ]);
  // Recurring payments, when the Space has them on. A failure here must not take Plan down.
  const workspaceId = await getActiveWorkspaceId();
  const recurring: RecurringRow[] | null = workspaceId && isRecurringPaymentsEnabled(workspaceId)
    ? await supabaseSession()
      .then((client) => loadRecurring(client, workspaceId))
      .then((r) => r.payments)
      .catch((): null => null)
    : null;
  const todayKey = kigaliDateKey(new Date().toISOString());
  // An "active" budget whose month is over: offer the one-tap roll-over here too.
  // Active budgets against what the plan includes. Nothing is locked or hidden; this only warns.
  // A plan that includes none (0) is already offered an upgrade above, so it gets no count notice.
  const budgetLimit = plan.fourPlanEnabled ? PRICING_POLICY[publicPlanForStored(plan.plan)].counts.budgets : null;
  const activeBudgetCount = budgets.filter((b) => b.status === "active").length;
  const budgetAllowance = plan.fourPlanEnabled && budgetLimit !== 0 ? limitState(activeBudgetCount, budgetLimit) : null;
  const endedActive = budgets.find(
    (b) => b.status === "active" && budgetPeriodState(b.period_start, b.period_end, todayKey) === "ended",
  );

  return (
    <div>
      <PageHeader
        title="Budgets"
        subtitle="Your 50/15/5/30 budgets, from draft to archived"
        action={
          <div className="flex items-center gap-3">
            <Link
              href="/budgets/goals"
              className="text-sm font-medium text-accent hover:underline"
            >
              Goals
            </Link>
            <Link
              href="/budgets/categories"
              className="text-sm font-medium text-accent hover:underline"
            >
              Categories
            </Link>
            <Link
              href={upgradeRequired ? "/settings/billing" : "/budgets/new"}
              className="min-h-11 rounded-control bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground"
            >
              {upgradeRequired ? "Upgrade to Personal" : "New budget"}
            </Link>
          </div>
        }
      />

      {budgetAllowance?.state === "near" && (
        <p className="mb-3 text-sm text-text-muted">
          You have {budgetAllowance.used} of the {budgetAllowance.limit} active budgets your plan includes.
        </p>
      )}
      {budgetAllowance?.state === "exhausted" && (
        <p className="mb-3 text-sm text-text-muted">
          You&apos;ve reached the {budgetAllowance.limit} active budgets your plan includes. Existing budgets stay as they are.{" "}
          <Link href="/settings/billing" className="underline">See plans</Link>.
        </p>
      )}
      {endedActive && (
        <div className="mb-3">
          <BudgetEndedCard
            budgetId={endedActive.id}
            budgetName={endedActive.name}
            periodEnd={endedActive.period_end}
            monthName={monthPeriodFor(todayKey).monthName}
          />
        </div>
      )}

      {budgets.length === 0 ? (
        <EmptyState
          title="No budgets yet"
          description="Create a budget to start planning with the 50/15/5/30 model."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {budgets.map((budget) => (
            <Link
              key={budget.id}
              href={`/budgets/${budget.id}`}
              className="flex flex-col gap-1 rounded-card border border-border-subtle bg-surface p-4 transition-colors hover:bg-background"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-text-primary">{budget.name}</span>
                <BudgetStatusBadge status={budget.status} />
              </div>
              <p className="text-xs text-text-muted">
                {formatCalendarDate(budget.period_start)} – {formatCalendarDate(budget.period_end)}
              </p>
              <p className="text-sm text-text-secondary">
                <Sensitive>
                  {isSupportedCurrency(budget.currency)
                    ? formatMoney(
                        BigInt(budget.normalized_monthly_income_minor),
                        budget.currency,
                      )
                    : `${budget.normalized_monthly_income_minor} ${budget.currency}`}
                </Sensitive>{" "}
                / month
              </p>
            </Link>
          ))}
        </div>
      )}

      <PlanGoals goals={goals} />

      {recurring && <PlanRecurring payments={recurring} today={kigaliToday()} />}
    </div>
  );
}

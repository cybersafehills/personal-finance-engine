"use client";

import Link from "next/link";
import { usePrivacy } from "../PrivacyProvider";
import { formatMoney, isSupportedCurrency } from "../../lib/money";
import type { GoalRow } from "../../lib/queries";

const SHOWN = 2;

/**
 * Goals on the Plan page, as on the phone: the first couple of active ones and
 * the way to the rest. `null` means they could not be loaded. Nothing here
 * moves money into a goal.
 */
export function PlanGoals({ goals }: { goals: GoalRow[] | null }) {
  const { isBalanceMasked } = usePrivacy();
  const active = (goals ?? []).filter(
    (g) => g.status === "active" && isSupportedCurrency(g.currency),
  );

  return (
    <section aria-labelledby="plan-goals" className="mt-6 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="plan-goals" className="text-base font-semibold text-text-primary">Goals</h2>
        <Link href="/budgets/goals" className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline">
          All goals
        </Link>
      </div>
      <div className="flex flex-col gap-4 rounded-card border border-border-subtle bg-surface p-4">
        {goals === null ? (
          <p role="alert" className="text-sm text-text-secondary">
            Couldn’t load your goals. Reload the page to try again.
          </p>
        ) : active.length === 0 ? (
          <p className="text-sm text-text-muted">No active goals.</p>
        ) : (
          active.slice(0, SHOWN).map((goal) => {
            const currency = goal.currency;
            if (!isSupportedCurrency(currency)) return null;
            const percent = goal.target_amount_minor > 0
              ? Math.min(100, Math.max(0, Math.round((goal.current_amount_minor / goal.target_amount_minor) * 100)))
              : 0;
            return (
              <Link key={goal.id} href={`/budgets/goals/${goal.id}`} className="flex flex-col gap-1.5 rounded-control hover:bg-background">
                <span className="text-sm font-medium text-text-primary">{goal.name}</span>
                {isBalanceMasked ? (
                  <span className="text-sm text-text-muted">Amounts hidden</span>
                ) : (
                  <>
                    <span
                      role="progressbar"
                      aria-label={`${goal.name} progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={percent}
                      className="block h-1.5 overflow-hidden rounded-full bg-background"
                    >
                      <span className="block h-full bg-accent" style={{ width: `${percent}%` }} />
                    </span>
                    <span className="text-sm text-text-secondary tabular-nums">
                      {formatMoney(BigInt(goal.current_amount_minor), currency)} of{" "}
                      {formatMoney(BigInt(goal.target_amount_minor), currency)}
                    </span>
                  </>
                )}
              </Link>
            );
          })
        )}
        {active.length > SHOWN && (
          <p className="text-xs text-text-muted">{active.length - SHOWN} more in All goals</p>
        )}
      </div>
    </section>
  );
}

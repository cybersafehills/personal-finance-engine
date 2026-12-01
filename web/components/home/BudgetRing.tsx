"use client";

import Link from "next/link";
import type { DashboardBudgetSummary } from "../../lib/queries";
import { budgetRingState, daysLeftLabel, HOME_BUDGET_STATUS } from "../../lib/home/home-budget";
import { TargetIcon } from "../icons";
import { usePrivacy } from "../PrivacyProvider";

const RADIUS = 22;
const LENGTH = 2 * Math.PI * RADIUS;
// The ring sits on the green balance card in both themes, so these never flip.
const TONES = { ok: "#8ff0b8", watch: "#ffd75e", over: "#ffd2c6" };

/**
 * The current budget as a small ring on the balance card: how much is used,
 * coloured by how it is going. The number is written inside and the status is
 * in the link's name, so colour is never the only signal. A finished or
 * missing budget shows a plain target.
 */
export function BudgetRing({ budget }: { budget: DashboardBudgetSummary | null }) {
  const { isBalanceMasked } = usePrivacy();
  const current = budget?.isCurrent ? budget : null;
  const ring = current
    ? budgetRingState(current.percentUsed, current.worstStatus, isBalanceMasked)
    : null;
  const name = current
    ? [
        `Budget, ${current.budgetName}`,
        ring?.percent ? `${ring.percent} used` : null,
        HOME_BUDGET_STATUS[current.worstStatus].label,
        daysLeftLabel(current.daysRemainingInPeriod),
        "View budget",
      ].filter(Boolean).join(". ")
    : "No budget for today. View budgets";

  return (
    <Link
      href={current ? `/budgets/${current.budgetId}` : "/budgets"}
      aria-label={name}
      title={name}
      className="relative flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full text-accent-foreground hover:bg-accent-foreground/10"
    >
      <svg viewBox="0 0 52 52" className="absolute inset-0" aria-hidden="true">
        <circle cx="26" cy="26" r={RADIUS} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="5" />
        {ring && ring.fraction > 0 && (
          <circle
            cx="26" cy="26" r={RADIUS} fill="none" stroke={TONES[ring.tone]} strokeWidth="5"
            strokeLinecap="round" strokeDasharray={`${ring.fraction * LENGTH} ${LENGTH}`}
            transform="rotate(-90 26 26)"
          />
        )}
      </svg>
      {ring?.percent
        ? <span aria-hidden="true" className="text-xs font-semibold tabular-nums">{ring.percent}</span>
        : <TargetIcon className="h-5 w-5" />}
    </Link>
  );
}

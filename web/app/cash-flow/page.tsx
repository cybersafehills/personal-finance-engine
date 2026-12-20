import Link from "next/link";
import { getActiveWorkspaceId } from "../../lib/queries";
import { workspaceHasFeature } from "../../lib/entitlements/gate";
import { PageHeader } from "../../components/PageHeader";
import { EmptyState } from "../../components/EmptyState";
import { CashFlowChart } from "../../components/home/CashFlowChart";
import { HomeSection } from "../../components/home/HomeSection";
import { formatCalendarDate } from "../../components/BudgetStatusBadge";
import { getCashFlow } from "../../lib/home/home-insights";
import {
  customWindow,
  monthsWindow,
  TREND_MONTH_CHOICES,
  type TrendMonths,
} from "../../lib/home/home-math";
import { kigaliDateKey } from "../../lib/kigali-time";

export const dynamic = "force-dynamic";

const FIELD = "min-h-11 rounded-control border border-border-subtle bg-surface px-3 text-sm text-text-primary";

export default async function CashFlowPage({ searchParams }: PageProps<"/cash-flow">) {
  const sp = await searchParams;
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const months = TREND_MONTH_CHOICES.find((m) => String(m) === str(sp.months)) ?? (6 as TrendMonths);
  const from = str(sp.from);
  const to = str(sp.to);

  const now = new Date();
  const customAllowed = await workspaceHasFeature(await getActiveWorkspaceId(), "custom_analysis_periods");
  const asked = customAllowed && (from || to) ? customWindow(from, to, now) : null;
  const range = asked?.ok ? asked.window : monthsWindow(months, now);
  const custom = asked?.ok === true;
  const result = await getCashFlow(range);

  const shownFrom = kigaliDateKey(range.from);
  const shownTo = kigaliDateKey(new Date(Date.parse(range.to) - 1).toISOString());

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Cash flow" subtitle="Money in and out" backHref="/" backLabel="Home" />

      {result.state === "off" ? (
        <EmptyState
          title="Cash flow isn't available yet"
          description="It isn't turned on for this Space."
        />
      ) : (
        <>
          <nav aria-label="Period" className="flex flex-wrap gap-2">
            {TREND_MONTH_CHOICES.map((m) => {
              const selected = !custom && m === months;
              return (
                <Link
                  key={m}
                  href={`/cash-flow?months=${m}`}
                  aria-current={selected ? "page" : undefined}
                  className={`flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${
                    selected
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border-subtle bg-surface text-text-secondary"
                  }`}
                >
                  {m} month{m === 1 ? "" : "s"}
                </Link>
              );
            })}
          </nav>

          {customAllowed ? <form action="/cash-flow" className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-text-muted">
              From date
              <input type="date" name="from" required defaultValue={from || shownFrom} className={FIELD} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-text-muted">
              To date
              <input type="date" name="to" required defaultValue={to || shownTo} className={FIELD} />
            </label>
            <button
              type="submit"
              className="min-h-11 rounded-control border border-border-subtle bg-surface px-4 text-sm font-medium text-accent"
            >
              Apply dates
            </button>
          </form> : <Link href="/settings/billing" className="text-sm text-accent">Custom date analysis is included in Personal Plus and Business.</Link>}
          {asked && !asked.ok && (
            <p role="alert" className="text-sm text-attention">{asked.error}</p>
          )}

          <HomeSection title={`${formatCalendarDate(shownFrom)} – ${formatCalendarDate(shownTo)}`}>
            {result.state === "error"
              ? <p role="alert" className="text-sm text-attention">{result.message}</p>
              : <CashFlowChart blocks={result.blocks} />}
          </HomeSection>
        </>
      )}
    </div>
  );
}

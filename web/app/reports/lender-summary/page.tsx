import { notFound } from "next/navigation";
import { PageHeader } from "../../../components/PageHeader";
import { EmptyState } from "../../../components/EmptyState";
import { LenderSummaryFlow } from "../../../components/LenderSummaryFlow";
import { isLenderSummaryEnabled } from "../../../lib/lender-summary-flag";
import { getLenderSummaryQuote, listLenderSummaries } from "../../../lib/lender-summary";
import { statementPeriodLabel } from "../../../lib/statement-period";

export const dynamic = "force-dynamic";

// Lender summary (credits service `specialized_report`). Dark unless LENDER_SUMMARY_ENABLED.
export default async function LenderSummaryPage() {
  if (!isLenderSummaryEnabled()) notFound();

  const [quote, summaries] = await Promise.all([getLenderSummaryQuote(), listLenderSummaries()]);

  return (
    <div>
      <PageHeader
        title="Lender summary"
        subtitle="A PDF of your income, spending and regular income over the last 3, 6 or 12 whole months, for a loan or rental application. Built only from the transactions recorded in OneLedger."
        backHref="/reports"
        backLabel="Reports"
      />

      <LenderSummaryFlow initialQuote={quote} />

      <h2 className="mt-8 mb-3 text-sm font-semibold uppercase tracking-wide text-text-muted">Your summaries</h2>
      {summaries.length === 0
        ? <EmptyState title="No lender summaries yet" description="Summaries you create appear here, ready to download again at no cost." />
        : (
          <ul className="flex flex-col gap-2">
            {summaries.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border-subtle bg-surface p-4"
              >
                <div>
                  <p className="text-sm font-medium text-text-primary">{statementPeriodLabel(s.periodStart, s.periodEnd)}</p>
                  <p className="text-xs text-text-muted">{s.months} months</p>
                </div>
                <a
                  href={`/api/reports/lender-summaries/${s.id}/document`}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-accent hover:underline"
                >
                  Download PDF
                </a>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

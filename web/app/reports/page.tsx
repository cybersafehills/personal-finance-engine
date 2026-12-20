import { requestDailyReport } from "./actions";
import { getPricingCredits } from "../../lib/pricing-credits";
import { limitState } from "../../shared/plan-gate.ts";
import { getActiveWorkspaceId } from "../../lib/queries";
import Link from "next/link";
import { getReportRuns } from "../../lib/queries";
import { PageHeader } from "../../components/PageHeader";
import { EmptyState } from "../../components/EmptyState";
import { SaveOnSavings } from "../../components/pay/SaveOnSavings";
import { ReportStatusBadge } from "../../components/ReportStatusBadge";
import { StatementsTabs } from "../../components/StatementsTabs";
import { isFinancialStatementsEnabled } from "../../lib/financial-statements";
import { isInsightsCenterEnabled } from "../../lib/insights/insights-page-data";
import { formatZonedDate, formatZonedDateTime } from "../../lib/format";
import { isAiAssessmentEnabled } from "../../lib/ai/assessment-flag";
import { isLenderSummaryEnabled } from "../../lib/lender-summary-flag";

export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ generation?: string }> }) {
  const { generation } = await searchParams;
  const workspaceId = await getActiveWorkspaceId();
  const credits = workspaceId ? await getPricingCredits(workspaceId) : null;
  const reportAllowance = credits?.enforced ? limitState(credits.credits.reports.used, credits.credits.reports.limit) : null;
  const [reports, insightsEnabled] = await Promise.all([
    getReportRuns(),
    isInsightsCenterEnabled(),
  ]);
  const statementsEnabled = isFinancialStatementsEnabled();
  const assessmentEnabled = isAiAssessmentEnabled();
  const lenderSummaryEnabled = isLenderSummaryEnabled();

  return (
    <div>
      {statementsEnabled && <StatementsTabs />}
      <PageHeader
        title="Reports"
        subtitle="Your daily financial reports"
        action={
          <div className="flex items-center gap-4">
            {lenderSummaryEnabled && (
              <Link
                href="/reports/lender-summary"
                className="text-sm font-medium text-accent hover:underline"
              >
                Lender summary
              </Link>
            )}
            {assessmentEnabled && (
              <Link
                href="/reports/assessment"
                className="text-sm font-medium text-accent hover:underline"
              >
                Assess my finances
              </Link>
            )}
            {insightsEnabled && (
              <Link
                href="/insights"
                className="text-sm font-medium text-accent hover:underline"
              >
                Insights
              </Link>
            )}
            <Link
              href="/settings/reports"
              className="text-sm font-medium text-accent hover:underline"
            >
              Settings
            </Link>
          </div>
        }
      />

      <div className="mb-4 rounded-card border border-border-subtle p-4">
        {credits?.enforced && <p className="mb-2 text-sm text-text-muted">{credits.balance ? `${credits.balance.remaining} credits left this month. A report uses ${credits.credits.reports.cost ?? 10}.` : `${credits.credits.reports.remaining} reports left this month.`}</p>}
        <form action={requestDailyReport}><button className="min-h-11 font-medium text-accent" type="submit">Generate latest daily report</button></form>
        {reportAllowance?.state === "near" && <p className="mt-2 text-sm text-text-muted">{reportAllowance.remaining} of your {reportAllowance.limit} plan reports are left this month.</p>}
        {(generation === "credits_exhausted" || reportAllowance?.state === "exhausted") && <p role="status" className="mt-2 text-sm text-text-muted">You&apos;ve used this month&apos;s reports. They refresh next month, or <Link href="/settings/billing" className="underline">see your plan</Link>.</p>}
        {generation && generation !== "credits_exhausted" && <p role="status" className="text-sm text-text-muted">A report could not be generated right now. Try again.</p>}
      </div>
      {/* Save On: fees saved by sending in parts, as its own section. Absent when Save On is off. */}
      <div className="mb-4 empty:hidden">
        <SaveOnSavings />
      </div>

      {reports.length === 0 ? (
        <EmptyState
          title="No reports yet"
          description="Generate your latest report or manage scheduled summaries in Settings."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {reports.map((report) => (
            <Link
              key={report.id}
              href={`/reports/${report.id}`}
              className="flex flex-col gap-1 rounded-card border border-border-subtle bg-surface p-4 transition-colors hover:bg-background"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-text-primary">
                  {formatZonedDate(report.period_start, report.timezone)}
                </span>
                <ReportStatusBadge status={report.status} />
              </div>
              <p className="text-xs text-text-muted">
                {report.generated_at
                  ? `Generated ${formatZonedDateTime(report.generated_at, report.timezone)}`
                  : "Not yet generated"}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

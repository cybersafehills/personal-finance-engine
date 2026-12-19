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

export default async function ReportsPage() {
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

      {/* Save On: fees saved by sending in parts, as its own section. Absent when Save On is off. */}
      <div className="mb-4 empty:hidden">
        <SaveOnSavings />
      </div>

      {reports.length === 0 ? (
        <EmptyState
          title="No reports yet"
          description="Turn on daily reports in Settings to start receiving a financial summary each morning."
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

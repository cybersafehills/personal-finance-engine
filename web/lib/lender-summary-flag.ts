// Lender summary (credits service `specialized_report`, 15 credits). Runtime gate, read on the
// server. OFF unless the env var is exactly "true", the same opt-in convention as
// FINANCIAL_STATEMENTS_ENABLED (lib/financial-statements.ts).
//
// While off: the /reports/lender-summary page 404s, its server actions refuse, the web and app
// download routes and POST /api/mobile/lender-summaries answer "unavailable", and no link to it
// is shown. Even when on, the service refuses unless the credit charge succeeds (it is sold only
// through credits: runWithCredits(..., required: true)).
export function isLenderSummaryEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.LENDER_SUMMARY_ENABLED === "true";
}

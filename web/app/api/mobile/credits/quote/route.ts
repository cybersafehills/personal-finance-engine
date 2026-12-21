import { NextRequest } from "next/server";

import { getCreditQuote } from "../../../../../lib/credits/server";
import { isAiAssessmentEnabled } from "../../../../../lib/ai/assessment-flag";
import { isFinancialStatementsEnabled } from "../../../../../lib/financial-statements";
import { isLenderSummaryEnabled } from "../../../../../lib/lender-summary-flag";
import { MobileApiError, mobileGet, mobileOptions } from "../../../../../lib/mobile-request";
import { getActiveWorkspaceId } from "../../../../../lib/queries";
import { type AppQuoteService, parseAppQuoteService, quoteDescription } from "../../../../../shared/credits";

// GET /api/mobile/credits/quote?service=pdf_statement|specialized_report|ai_assessment - what one use of a paid
// service would cost in the Space the app is viewing (X-Workspace-Id, membership-checked), so the
// app can show the cost before the person confirms. Read-only: nothing is held or charged here,
// and the charge itself is still decided by the database when the service runs.
// A detailed or multi-account statement costs 2 units of the plan allowance: add &units=2.
// Answers {quote, description}. quote is null while credits or the service's own flag are off;
// then, or when the service is disabled or cannot be paid for, description is
// "This isn't available yet." and the app keeps Confirm disabled. Any other service is a 400.

export const OPTIONS = mobileOptions;

const FEATURE_ON: Record<AppQuoteService, () => boolean> = {
  // A null statement quote means "credits are off": the app still lets the statement run free.
  pdf_statement: () => isFinancialStatementsEnabled(),
  specialized_report: () => isLenderSummaryEnabled(),
  ai_assessment: () => isAiAssessmentEnabled(),
};

export function GET(request: NextRequest) {
  return mobileGet(request, "credits-quote", async () => {
    const service = parseAppQuoteService(request.nextUrl.searchParams.get("service"));
    if (!service) throw new MobileApiError(400, "invalid_request", "Unknown service.");
    const workspaceId = FEATURE_ON[service]() ? await getActiveWorkspaceId() : null;
    const quote = workspaceId ? await getCreditQuote(workspaceId, service,
      service === "pdf_statement" && request.nextUrl.searchParams.get("units") === "2" ? 2 : 1) : null;
    return { quote, description: quoteDescription(quote) };
  });
}

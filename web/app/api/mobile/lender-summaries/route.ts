import { NextRequest } from "next/server";
import { MobileApiError, mobileGet, mobilePost, mobilePostOptions } from "../../../../lib/mobile-request";
import { isLenderSummaryEnabled } from "../../../../lib/lender-summary-flag";
import { isDocumentRecord } from "../../../../lib/mobile-document-generation";

// GET /api/mobile/lender-summaries - the active Space's past summaries (X-Workspace-Id), newest
// first, read under the caller's session (RLS: members only). Never charged.
// POST /api/mobile/lender-summaries {months: 3|6|12, clientToken: uuid} - create a lender summary
// in the Space the app is viewing (X-Workspace-Id) and charge for it, exactly as the web action
// does (lib/lender-summary.ts createLenderSummaryWithCredits). Answers {result} with the same
// outcome shape as the web; a repeated clientToken returns the stored summary (deduped: true) and
// is never charged twice. 404 while LENDER_SUMMARY_ENABLED is off.

export const OPTIONS = mobilePostOptions;
export const maxDuration = 60;

export function GET(request: NextRequest) {
  return mobileGet(request, "lender-summaries", async () => {
    if (!isLenderSummaryEnabled()) {
      throw new MobileApiError(404, "unavailable", "Lender summaries aren't available right now.");
    }
    const { listLenderSummaries } = await import("../../../../lib/lender-summary");
    return { summaries: await listLenderSummaries() };
  });
}

export function POST(request: NextRequest) {
  return mobilePost(request, "lender-summary-create", async (body) => {
    if (!isLenderSummaryEnabled()) {
      throw new MobileApiError(404, "unavailable", "Lender summaries aren't available right now.");
    }
    if (!isDocumentRecord(body)) {
      throw new MobileApiError(400, "invalid_request", "Choose 3, 6 or 12 months and try again.");
    }
    const { createLenderSummaryWithCredits } = await import("../../../../lib/lender-summary");
    return { result: await createLenderSummaryWithCredits({ months: body.months, clientToken: body.clientToken }) };
  });
}

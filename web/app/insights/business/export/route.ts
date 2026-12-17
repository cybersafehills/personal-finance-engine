import { NextRequest } from "next/server";
import { businessCashFlowCsv } from "../../../../lib/insights/business-cash-flow";
import { getInsightsContext } from "../../../../lib/insights/insights-page-data";
import { isOrganisationSpace, loadBusinessView } from "../../../../lib/insights/plan-views-data";
import { resolvePagePeriod } from "../../../../lib/insights/plan-views-period";

// The Business cash flow as a spreadsheet. Not plan-gated: exports of your own records never are
// (docs/plan-limits.md). Still needs the flag, a signed-in member and an organisation's Space.

export async function GET(request: NextRequest) {
  const ctx = await getInsightsContext();
  if (!ctx || !await isOrganisationSpace(ctx.workspaceId)) return new Response("Not found", { status: 404 });
  const { period, query } = await resolvePagePeriod(ctx, Object.fromEntries(request.nextUrl.searchParams));
  const view = await loadBusinessView(ctx.workspaceId, period);
  if (!view) return new Response("This period has too many transactions. Choose a shorter one.", { status: 422 });
  return new Response(businessCashFlowCsv(view.blocks, { from: query.fromKey, to: query.toKey }), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="cash-flow-${query.fromKey}-to-${query.toKey}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}

import { NextRequest } from "next/server";
import { mobileGet, mobileOptions, MobileApiError } from "../../../../../lib/mobile-request";
import { requireFlag, resolveMobileWorkspace } from "../../../../../lib/mobile-workspace";
import { serializeBusinessCashFlow } from "../../../../../lib/insights/business-cash-flow";
import { parseOverviewParams } from "../../../../../lib/insights/insights-api";
import { requireCustomPeriod, requirePlanFeature } from "../../../../../lib/insights/plan-gates";
import { isOrganisationSpace, loadBusinessView } from "../../../../../lib/insights/plan-views-data";

// GET /api/mobile/insights/business?from&to[&period=custom] - Business cash flow
// (docs/mobile-api.md). Organisation Spaces only, sold as Business; 404 anywhere else.

export const OPTIONS = mobileOptions;

export function GET(request: NextRequest) {
  return mobileGet(request, "insights-business", async () => {
    const parsed = parseOverviewParams(request.nextUrl.searchParams);
    if (!parsed.ok) throw new MobileApiError(400, parsed.error);

    const { workspaceId } = await resolveMobileWorkspace(parsed.value.workspaceId);
    requireFlag("INSIGHTS_CENTER", workspaceId);
    if (!await isOrganisationSpace(workspaceId)) throw new MobileApiError(404, "not_found");
    await requirePlanFeature(workspaceId, "business_cash_flow");
    await requireCustomPeriod(parsed.value.customPeriod, workspaceId);

    const view = await loadBusinessView(workspaceId, parsed.value.scope);
    if (!view) throw new MobileApiError(422, "range_too_large");
    return {
      workspace_id: workspaceId,
      period: view.period,
      computed_at: view.computedAt,
      currencies: view.blocks.map(serializeBusinessCashFlow),
    };
  });
}

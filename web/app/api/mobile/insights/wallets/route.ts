import { NextRequest } from "next/server";
import { mobileGet, mobileOptions, MobileApiError } from "../../../../../lib/mobile-request";
import { requireFlag, resolveMobileWorkspace } from "../../../../../lib/mobile-workspace";
import { parseOverviewParams } from "../../../../../lib/insights/insights-api";
import { requireCustomPeriod, requirePlanFeature } from "../../../../../lib/insights/plan-gates";
import { loadWalletsView } from "../../../../../lib/insights/plan-views-data";
import { serializeCombinedForecast, serializeWalletsCurrency } from "../../../../../lib/insights/wallets-overview";
import { FORECAST_HORIZONS } from "../../../../../lib/intelligence/forecast-api";

// GET /api/mobile/insights/wallets?from&to[&period=custom][&days=7|14|30] - every wallet together
// (docs/mobile-api.md). Dark unless INSIGHTS_CENTER covers the Space; sold as VIP and Business.

export const OPTIONS = mobileOptions;

export function GET(request: NextRequest) {
  return mobileGet(request, "insights-wallets", async () => {
    const q = request.nextUrl.searchParams;
    const parsed = parseOverviewParams(q);
    if (!parsed.ok) throw new MobileApiError(400, parsed.error);
    const days = FORECAST_HORIZONS.find((d) => String(d) === (q.get("days") ?? "30"));
    if (!days) throw new MobileApiError(400, "invalid_forecast_scope");

    const { workspaceId } = await resolveMobileWorkspace(parsed.value.workspaceId);
    requireFlag("INSIGHTS_CENTER", workspaceId);
    await requirePlanFeature(workspaceId, "multi_wallet_insights");
    await requireCustomPeriod(parsed.value.customPeriod, workspaceId);

    const view = await loadWalletsView(workspaceId, parsed.value.scope, days);
    if (!view) throw new MobileApiError(422, "range_too_large");
    return {
      workspace_id: workspaceId,
      period: view.period,
      computed_at: view.computedAt,
      currencies: view.currencies.map(serializeWalletsCurrency),
      forecast: view.forecast && serializeCombinedForecast(view.forecast),
    };
  });
}

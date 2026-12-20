import "server-only";
import { workspaceHasFeature } from "../entitlements/gate";
import { formatDateKeyLabel } from "../format";
import { zonedDateKey } from "../report-period";
import type { InsightsContext } from "./insights-page-data";
import { parseInsightsQuery, resolveWindow } from "./insights-params";

/** The period in a page's address. Own dates fall back to this month when the plan has none. */
export async function resolvePagePeriod(
  ctx: InsightsContext,
  sp: Record<string, string | string[] | undefined>,
) {
  const todayKey = zonedDateKey(new Date(), ctx.timezone);
  let query = parseInsightsQuery(sp, todayKey);
  const customLocked = query.preset === "custom" &&
    !(await workspaceHasFeature(ctx.workspaceId, "custom_analysis_periods"));
  if (customLocked) query = parseInsightsQuery({ period: "this_month" }, todayKey);
  const { from, to } = resolveWindow(query, ctx.timezone);
  return {
    query,
    customLocked,
    period: { from, to },
    label: query.fromKey === query.toKey
      ? formatDateKeyLabel(query.fromKey)
      : `${formatDateKeyLabel(query.fromKey)} – ${formatDateKeyLabel(query.toKey)}`,
  };
}

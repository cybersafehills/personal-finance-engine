import "server-only";
import { isBasicInsightPeriod } from "./basic-period.ts";
import type { InsightScope } from "./insights-math.ts";
import { getWorkspacePlanState, workspaceHasFeature } from "../entitlements/gate";
import { MobileApiError } from "../mobile-request";
import type { Entitlement } from "../../shared/plans";

// Plan checks shared by the app's Insights routes. Inert until FEATURE_GATING_ENABLED is on.

export async function requirePlanFeature(workspaceId: string, entitlement: Entitlement): Promise<void> {
  if (!await workspaceHasFeature(workspaceId, entitlement)) {
    throw new MobileApiError(403, "plan_feature_unavailable");
  }
}

/** Choosing your own dates is sold as VIP and Business; the ready-made periods stay for everyone. */
export async function requireCustomPeriod(custom: boolean, workspaceId: string, scope?: Pick<InsightScope, "from" | "to">, timezone = "Africa/Kigali"): Promise<void> {
  const state = await getWorkspacePlanState(workspaceId);
  const arbitrary = state.fourPlanEnabled && scope && !isBasicInsightPeriod(scope, timezone);
  if ((custom || arbitrary || state.lookupFailed) && !await workspaceHasFeature(workspaceId, "custom_analysis_periods")) {
    throw new MobileApiError(403, "plan_custom_period_unavailable");
  }
}

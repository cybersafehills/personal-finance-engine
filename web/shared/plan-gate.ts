// One model for "is this in the plan, and how close is the user to its allowance?". Pure and
// framework-free so the web and the mobile app say the same thing (web/shared is also watched by
// Metro). The server stays the authority: this only decides what to show.

import { lowestPlanFor, planHasEntitlement, type Entitlement, type Plan } from "./plans.ts";

/** At or above this share of an allowance the user is told before they run out. */
export const NEAR_LIMIT_SHARE = 0.8;

export type LimitState =
  | { state: "unlimited"; used: number }
  | { state: "included"; used: number; limit: number; remaining: number }
  | { state: "near"; used: number; limit: number; remaining: number }
  | { state: "exhausted"; used: number; limit: number; remaining: 0 };

/** How a count or credit allowance stands. A limit of 0 means the plan doesn't include it at all. */
export function limitState(used: number, limit: number | null): LimitState {
  if (limit === null) return { state: "unlimited", used };
  const remaining = Math.max(0, limit - used);
  if (used >= limit) return { state: "exhausted", used, limit, remaining: 0 };
  if (limit > 0 && used >= Math.ceil(limit * NEAR_LIMIT_SHARE)) return { state: "near", used, limit, remaining };
  return { state: "included", used, limit, remaining };
}

export type FeatureGate =
  | { state: "included" }
  | { state: "locked"; feature: Entitlement; currentPlan: Plan; nextPlan: Plan | null };

/** Whether a feature is in the user's plan, and the cheapest plan that includes it when it isn't. */
export function featureGate(feature: Entitlement, currentPlan: Plan): FeatureGate {
  if (planHasEntitlement(currentPlan, feature)) return { state: "included" };
  return { state: "locked", feature, currentPlan, nextPlan: lowestPlanFor(feature) };
}

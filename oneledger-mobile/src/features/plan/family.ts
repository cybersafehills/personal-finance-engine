import type { PlanId } from "./catalog";

/** Personal plans are swiped through together; Business has a screen of its own. */
export const PERSONAL_PLANS: readonly PlanId[] = ["personal", "vip"];
export const familyOf = (plan: PlanId): readonly PlanId[] => (plan === "business" ? ["business"] : PERSONAL_PLANS);

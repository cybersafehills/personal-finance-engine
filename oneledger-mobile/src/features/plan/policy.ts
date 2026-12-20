import { PRICING_POLICY } from "../../../../web/shared/pricing-policy";
// The plan policy, as decided: how the stored workspace tiers read as commercial plans, and
// what each commercial plan lets someone create. Pure data and checks. It grants nothing,
// changes no stored plan. Database creation guards exist behind a separate, disabled
// enforcement control; this helper is not a security boundary (see the implementation report).
import type { PlanId } from "./catalog";

export type StoredTier = "free" | "personal_plus" | "household" | "business";
export type Creatable = "wallets" | "budgets" | "goals" | "members";

/**
 * A reading of the stored tier for display and for limits only; nothing is migrated.
 * Free has no commercial plan; its allowances are FREE_LIMITS. Nobody is locked out.
 */
export const COMMERCIAL_READING: Record<StoredTier, PlanId | null> = {
  free: null,
  personal_plus: "personal",
  household: "vip",
  business: "business",
};

/** The catalogue's allowances. null means unlimited. Members counts everyone on the Space, owner included. */
export const LIMITS: Record<PlanId, Record<Creatable, number | null>> = {
  personal: PRICING_POLICY.personal.counts,
  vip: PRICING_POLICY.vip.counts,
  business: PRICING_POLICY.business.counts,
};
export const FREE_LIMITS: Record<Creatable, number | null> = PRICING_POLICY.free.counts;

/**
 * Whether one more can be created. Only creation is ever refused: existing items are never
 * deleted or hidden. An unknown tier (or none) never blocks.
 */
export function canCreate(tier: StoredTier | null, kind: Creatable, currentCount: number): boolean {
  if (!tier) return true;
  const plan = COMMERCIAL_READING[tier];
  const limit = (plan ? LIMITS[plan] : FREE_LIMITS)[kind];
  return limit === null || currentCount < limit;
}

/** Trial rule recommended for the store offers: Personal and VIP only, once per customer. */
export const TRIAL_PLANS: readonly PlanId[] = ["personal", "vip"];

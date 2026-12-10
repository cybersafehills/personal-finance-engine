// The plan policy, as decided: how the stored workspace tiers read as commercial plans, and
// what each commercial plan lets someone create. Pure data and checks. It grants nothing,
// changes no stored plan, and is not enforced server-side yet (see docs/growth-subscription-v2.md).
import type { PlanId } from "./catalog";

export type StoredTier = "free" | "personal_plus" | "household" | "business";
export type Creatable = "wallets" | "budgets" | "goals" | "members";

/**
 * A reading of the stored tier for display and for limits only; nothing is migrated.
 * Free has no commercial plan, so it has no limits to apply here and nobody is locked out.
 */
export const COMMERCIAL_READING: Record<StoredTier, PlanId | null> = {
  free: null,
  personal_plus: "personal",
  household: "vip",
  business: "business",
};

/** The catalogue's allowances. null means unlimited. Members counts people beyond the owner's own access. */
export const LIMITS: Record<PlanId, Record<Creatable, number | null>> = {
  personal: { wallets: 5, budgets: 5, goals: 3, members: 0 },
  vip: { wallets: null, budgets: null, goals: null, members: 0 },
  business: { wallets: null, budgets: null, goals: null, members: 3 },
};

/**
 * Whether one more can be created. Only creation is ever refused: existing items are never
 * deleted or hidden. An unknown tier (or none) never blocks.
 */
export function canCreate(tier: StoredTier | null, kind: Creatable, currentCount: number): boolean {
  const plan = tier ? COMMERCIAL_READING[tier] : null;
  if (!plan) return true;
  const limit = LIMITS[plan][kind];
  return limit === null || currentCount < limit;
}

/** Trial rule recommended for the store offers: Personal and VIP only, once per customer. */
export const TRIAL_PLANS: readonly PlanId[] = ["personal", "vip"];

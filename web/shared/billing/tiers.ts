// The commercial plan <-> stored workspace tier mapping, as implemented by
// create/apply_verified_subscription_event (migration 20270211000100) and read by
// oneledger-mobile/src/features/plan/policy.ts. The database function is the authority;
// this mirror exists so tests fail if the two ever disagree.
import type { BillingPlan } from "./products.ts";

export type StoredTier = "free" | "personal_plus" | "household" | "business";
export const TIER_BY_COMMERCIAL_PLAN: Record<BillingPlan, Exclude<StoredTier, "free">> = {
  personal: "personal_plus", vip: "household", business: "business",
};
export const COMMERCIAL_TIER: Record<StoredTier, BillingPlan | null> = {
  free: null, personal_plus: "personal", household: "vip", business: "business",
};

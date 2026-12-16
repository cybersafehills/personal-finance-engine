// Price versions. Live prices are in marketing/src/data/plans.ts (history is
// append-only there). A version below is only PREPARED until `approval` is set
// by the owner; publishing means appending its prices to plans.ts and to
// subscription_price_versions in one change. Historical versions are never edited.
import type { ProductKey } from "./products.ts";

export type PriceVersion = {
  id: string;
  /** Null until the owner has approved this exact price list. */
  approval: { approvedBy: string; approvedAt: string } | null;
  effectiveFrom: string | null;
  pricesRwf: Record<ProductKey, number>;
};

/** Annual = ten monthly payments (two months saved). Weekly and monthly are unchanged. */
export const PREPARED_2027_ANNUAL: PriceVersion = {
  id: "2027-annual-two-months-free",
  // Recorded from the owner's iOS 1.0 subscription brief (15 December 2026). Publishing is the
  // migration 20270315000600; merging it is what changes the production price list.
  approval: { approvedBy: "owner (OneLedger iOS 1.0 subscription brief)", approvedAt: "2026-12-15" },
  effectiveFrom: "when migrations 20270315000600 (yearly) and 20270315000700 (weekly) are applied",
  pricesRwf: {
    personal_weekly: 1500, personal_monthly: 4000, personal_yearly: 40000,
    vip_weekly: 3000, vip_monthly: 6000, vip_yearly: 60000,
    business_monthly: 15000, business_yearly: 150000,
  },
};

export const isPublishable = (v: PriceVersion): boolean => v.approval !== null && v.effectiveFrom !== null;

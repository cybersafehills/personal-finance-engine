// Commercial display catalog, verified against https://www.oneledger.me/pricing.
// It describes prices; it never maps or changes workspace entitlements.
export { PLANS, MONTHLY_RWF, priceRwf, formatRwf, CATEGORIES, STATUS_LABEL } from "../../../../marketing/src/data/plans";
export type { PlanId, Interval } from "../../../../marketing/src/data/plans";

export const PAYWALL_BENEFITS = {
  personal: [
    { icon: "credit-card", label: "Up to 5 wallets", status: "available" },
    { icon: "target", label: "5 budgets · 3 savings goals", status: "available" },
    { icon: "clock", label: "Unlimited transaction history", status: "available" },
    { icon: "pie-chart", label: "Everyday insights & reports", status: "available" },
  ],
  vip: [
    { icon: "layers", label: "Unlimited wallets, budgets & goals", status: "available" },
    { icon: "users", label: "A Shared Space for your household", status: "available" },
    { icon: "pie-chart", label: "Advanced spending insights", status: "available" },
    { icon: "trending-up", label: "Cash-flow forecasting", status: "rollout" },
  ],
  business: [
    { icon: "briefcase", label: "A dedicated business workspace", status: "available" },
    { icon: "credit-card", label: "Business wallets & categories", status: "available" },
    { icon: "bar-chart-2", label: "Business financial reports", status: "available" },
    { icon: "users", label: "Team roles & access", status: "rollout" },
  ],
} as const;

/** One future gateway seam. Display selections cannot grant access or take payment. */
export type PlanSelection = { plan: import("../../../../marketing/src/data/plans").PlanId; interval: import("../../../../marketing/src/data/plans").Interval };

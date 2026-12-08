// Commercial display catalog, verified against https://www.oneledger.me/pricing.
// It describes prices; it never maps or changes workspace entitlements.
export { PLANS, MONTHLY_RWF, priceRwf, formatRwf, CATEGORIES } from "../../../../marketing/src/data/plans";
export type { PlanId, Interval } from "../../../../marketing/src/data/plans";

export const PAYWALL_BENEFITS = {
  personal: [
    { icon: "credit-card", label: "Up to 5 wallets" },
    { icon: "target", label: "5 budgets · 3 savings goals" },
    { icon: "clock", label: "Unlimited transaction history" },
    { icon: "pie-chart", label: "Everyday insights & reports" },
  ],
  vip: [
    { icon: "layers", label: "Unlimited wallets, budgets & goals" },
    { icon: "users", label: "A Shared Space for your household" },
    { icon: "pie-chart", label: "Advanced spending insights" },
    { icon: "trending-up", label: "Cash-flow forecasting" },
  ],
  business: [
    { icon: "briefcase", label: "A dedicated business workspace" },
    { icon: "credit-card", label: "Business wallets & categories" },
    { icon: "bar-chart-2", label: "Business financial reports" },
    { icon: "users", label: "Team roles & access" },
  ],
} as const;

/** One future gateway seam. Display selections cannot grant access or take payment. */
export type PlanSelection = { plan: import("../../../../marketing/src/data/plans").PlanId; interval: import("../../../../marketing/src/data/plans").Interval };

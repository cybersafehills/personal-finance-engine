// The commercial catalogue shared with the website.
// It describes prices; it never maps or changes workspace entitlements.
export { PLANS, INTERVALS, offeredIntervals, intervalFor, priceRwf, formatRwf, priceUsdCents, formatUsd, CATEGORIES } from "../../../../marketing/src/data/plans";
export type { PlanId, Interval } from "../../../../marketing/src/data/plans";

export const PAYWALL_BENEFITS = {
  personal: [
    { icon: "credit-card", label: "Up to 5 wallets" },
    { icon: "target", label: "5 budgets · 3 savings goals" },
    { icon: "clock", label: "Unlimited transaction history" },
    { icon: "pie-chart", label: "12 reports · 5 statements per month" },
  ],
  vip: [
    { icon: "layers", label: "Unlimited wallets, budgets & goals" },
    { icon: "users", label: "Share with up to 5 people" },
    { icon: "pie-chart", label: "12 AI Insights · 10 invoice scans monthly" },
    { icon: "trending-up", label: "31 reports · 20 statements monthly" },
  ],
  business: [
    { icon: "layers", label: "Business approvals & reconciliation" },
    { icon: "bar-chart-2", label: "93 reports · 50 statements monthly" },
    { icon: "users", label: "Up to 3 people, including you" },
    { icon: "briefcase", label: "20 invoice scans monthly" },
  ],
} as const;

/** One future gateway seam. Display selections cannot grant access or take payment. */
export type PlanSelection = { plan: import("../../../../marketing/src/data/plans").PlanId; interval: import("../../../../marketing/src/data/plans").Interval };

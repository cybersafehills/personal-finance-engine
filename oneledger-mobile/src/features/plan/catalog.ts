// The commercial catalogue shared with the website.
// It describes prices; it never maps or changes workspace entitlements.
export { PLANS, INTERVALS, offeredIntervals, intervalFor, priceRwf, formatRwf, priceUsdCents, formatUsd, CATEGORIES } from "../../../../marketing/src/data/plans";
export type { PlanId, Interval } from "../../../../marketing/src/data/plans";

export const PAYWALL_BENEFITS = {
  personal: [
    { icon: "credit-card", label: "Up to 5 wallets" },
    { icon: "target", label: "5 budgets · 3 savings goals" },
    { icon: "clock", label: "Unlimited transaction history" },
    { icon: "pie-chart", label: "250 credits a month for reports & statements" },
  ],
  vip: [
    { icon: "layers", label: "Unlimited wallets, budgets & goals" },
    { icon: "users", label: "Share with up to 5 people" },
    { icon: "pie-chart", label: "1,200 credits a month" },
    { icon: "trending-up", label: "AI Insights & invoice scans" },
  ],
  business: [
    { icon: "layers", label: "Business approvals & reconciliation" },
    { icon: "bar-chart-2", label: "2,500 credits a month" },
    { icon: "users", label: "Up to 3 people, including you" },
    { icon: "briefcase", label: "Invoice scans & accountant packages" },
  ],
} as const;

/** One future gateway seam. Display selections cannot grant access or take payment. */
export type PlanSelection = { plan: import("../../../../marketing/src/data/plans").PlanId; interval: import("../../../../marketing/src/data/plans").Interval };

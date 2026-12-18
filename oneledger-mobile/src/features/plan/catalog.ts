// The commercial catalogue shared with the website.
// It describes prices; it never maps or changes workspace entitlements.
export { PLANS, FOR_SALE_PLANS, isPlanForSale, PRICE_USD_MONTHLY, PRICE_USD_YEARLY, formatUsd, INTERVALS, offeredIntervals, intervalFor, priceRwf, formatRwf, CATEGORIES } from "../../../../marketing/src/data/plans";
export type { PlanId, Interval } from "../../../../marketing/src/data/plans";

export const PAYWALL_BENEFITS = {
  personal: [
    { icon: "credit-card", label: "Unlimited wallets" },
    { icon: "target", label: "Monthly budgets & custom categories" },
    { icon: "trending-up", label: "Forecasting & unusual-payment insights" },
    { icon: "repeat", label: "Recurring automation & reminders" },
  ],
  vip: [
    { icon: "layers", label: "Unlimited wallets, budgets & goals" },
    { icon: "users", label: "A Shared Space for your household" },
    { icon: "pie-chart", label: "Unusual-payment insights" },
    { icon: "trending-up", label: "Cash-flow forecasting" },
  ],
  business: [
    { icon: "layers", label: "Everything in Personal" },
    { icon: "bar-chart-2", label: "Business cash-flow analysis" },
    { icon: "users", label: "Up to 3 people, including you" },
    { icon: "file-text", label: "Standard PDF statements included" },
  ],
} as const;

/** One future gateway seam. Display selections cannot grant access or take payment. */
export type PlanSelection = { plan: import("../../../../marketing/src/data/plans").PlanId; interval: import("../../../../marketing/src/data/plans").Interval };

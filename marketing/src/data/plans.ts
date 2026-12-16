// The commercial catalogue: plans, billing intervals and prices, in integer RWF.
// The website and the mobile app both read this file. It describes what is sold;
// it never grants access or changes a Space's entitlements.
// Do not change a price without sign-off.
export type PlanId = "personal" | "vip" | "business";
export type Interval = "weekly" | "monthly" | "yearly";
/** Stable across price changes. Business is not sold weekly. */
export type ProductId = Exclude<`${PlanId}_${Interval}`, "business_weekly">;

/** Every price each product has had, oldest first. The last one applies; append, never edit. */
export const PRICE_HISTORY_RWF: Record<ProductId, readonly number[]> = {
  personal_weekly: [1000, 1500],
  personal_monthly: [2500, 4000],
  personal_yearly: [30000, 48000, 40000],
  vip_weekly: [1500, 3000],
  vip_monthly: [5000, 6000],
  vip_yearly: [60000, 72000, 60000],
  business_monthly: [10000, 15000],
  business_yearly: [120000, 180000, 150000],
};

export const INTERVALS: Record<Interval, { label: string; unit: string; note: string }> = {
  weekly: { label: "Weekly", unit: "week", note: "Every 7 days" },
  monthly: { label: "Monthly", unit: "month", note: "Every month" },
  yearly: { label: "Yearly", unit: "year", note: "Once a year" },
};
export const INTERVAL_ORDER: readonly Interval[] = ["weekly", "monthly", "yearly"];

/** The current price, or null when the plan is not sold at that interval. */
export function priceRwf(plan: PlanId, interval: Interval): number | null {
  const history = (PRICE_HISTORY_RWF as Partial<Record<string, readonly number[]>>)[`${plan}_${interval}`];
  return history?.[history.length - 1] ?? null;
}
export const offeredIntervals = (plan: PlanId): Interval[] => INTERVAL_ORDER.filter((i) => priceRwf(plan, i) !== null);
/** Keeps the chosen interval where the plan sells it, and falls back to monthly. */
export const intervalFor = (plan: PlanId, wanted: Interval): Interval => (priceRwf(plan, wanted) === null ? "monthly" : wanted);
export const formatRwf = (n: number): string => "RWF " + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const PLANS: { id: PlanId; name: string; tagline: string; cta: string; badge?: string }[] = [
  { id: "personal", name: "Personal", tagline: "Everything you need to stay in control of your everyday finances.", cta: "Get started" },
  { id: "vip", name: "VIP", tagline: "Go beyond tracking. Understand your money and plan with confidence.", cta: "Choose VIP", badge: "Recommended" },
  { id: "business", name: "Business", tagline: "Keep your business finances organised, visible and under control.", cta: "Choose Business" },
];

type Cell = string | boolean;
export interface Row { name: string; help?: string; personal: Cell; vip: Cell; business: Cell }
export interface Category { title: string; rows: Row[] }

// No availability status: the owner lists every feature (see docs/first-release-planned-features.md).
export const CATEGORIES: Category[] = [
  { title: "Everyday financial management", rows: [
    { name: "Personal financial dashboard", personal: true, vip: true, business: true },
    { name: "Transaction history", help: "Your existing history is never hidden because of your plan.", personal: "Unlimited", vip: "Unlimited", business: "Unlimited" },
    { name: "Manual transaction recording", personal: true, vip: true, business: true },
    { name: "Supported SMS transaction capture", help: "Captures transactions from supported mobile money messages on a connected device.", personal: true, vip: true, business: true },
    { name: "Search and filtering", personal: true, vip: true, business: true },
    { name: "Daily financial summaries", personal: true, vip: true, business: true },
  ]},
  { title: "Wallets and accounts", rows: [
    { name: "Wallets / financial accounts", personal: "Up to 5", vip: "Unlimited", business: "Unlimited" },
    { name: "Multi-wallet intelligence", help: "Understand your activity across all wallets together instead of reviewing each one separately.", personal: false, vip: true, business: true },
  ]},
  { title: "Budgets and savings", rows: [
    { name: "Income and expense tracking", personal: true, vip: true, business: true },
    { name: "Transaction categories", personal: "Unlimited", vip: "Unlimited", business: "Unlimited" },
    { name: "Active budgets", personal: "Up to 5", vip: "Unlimited", business: "Unlimited" },
    { name: "Active savings goals", personal: "Up to 3", vip: "Unlimited", business: "Unlimited" },
    { name: "Recurring transaction tracking", personal: "Basic", vip: "Advanced", business: "Advanced" },
  ]},
  { title: "Financial intelligence", rows: [
    { name: "Spending analysis", personal: "Basic", vip: "Advanced patterns", business: "Advanced patterns" },
    { name: "Merchant and contact intelligence", personal: "Basic", vip: "Advanced", business: "Advanced" },
    { name: "Cash-flow forecasting", help: "Projects where your balance is heading based on your past activity.", personal: false, vip: true, business: true },
    { name: "Trend analysis and unusual-transaction insights", personal: false, vip: true, business: true },
    { name: "Custom analysis periods", personal: false, vip: true, business: true },
  ]},
  { title: "Reports and exports", rows: [
    { name: "Financial reports", personal: "Basic", vip: "More detailed", business: "Business reports" },
    { name: "PDF and CSV exports", personal: "Supported formats", vip: "Enhanced", business: "Business exports" },
  ]},
  { title: "Payments and utilities", rows: [
    { name: "Core payment utilities", help: "Availability depends on supported providers.", personal: "Where available", vip: "Advanced, where supported", business: "Advanced, where supported" },
  ]},
  { title: "Automation", rows: [
    { name: "Advanced financial automation", personal: false, vip: true, business: true },
  ]},
  { title: "Business management", rows: [
    { name: "Dedicated business workspace", help: "Keeps business money separate from personal money.", personal: false, vip: false, business: true },
    { name: "Business wallets and categorisation", personal: false, vip: false, business: true },
    { name: "Business cash-flow analysis and summaries", personal: false, vip: false, business: true },
    { name: "Customer and merchant intelligence", personal: false, vip: false, business: true },
  ]},
  { title: "Team collaboration", rows: [
    { name: "Shared Space with a partner or family", help: "Share goals, an inbox and selected accounts with people you trust.", personal: false, vip: true, business: true },
    { name: "Authorised users", personal: false, vip: false, business: "Up to 3, including the owner" },
    { name: "Role-based access", personal: false, vip: false, business: true },
  ]},
];


export const planUrl = (base: string, plan: PlanId, interval: Interval) => `${base}/signup?plan=${plan}&interval=${interval}`;

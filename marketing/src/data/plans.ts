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

// 2027 catalogue (owner, 18 December 2026): Free, Personal and Business, monthly or yearly. VIP and
// the weekly interval are retired from sale. Their RWF history above stays on record
// (append-only) and the ids stay valid so a legacy subscription is still recognised.
/** Plans offered to new customers. */
export const FOR_SALE_PLANS: readonly PlanId[] = ["personal", "business"];
export const isPlanForSale = (plan: PlanId): boolean => FOR_SALE_PLANS.includes(plan);
/** Approved monthly list prices in USD. Stores charge their own local price; web RWF prices are not yet approved. */
export const PRICE_USD_MONTHLY: Record<PlanId, number | null> = { personal: 0.99, vip: null, business: 5.99 };
/** Approved yearly list prices in USD. Personal yearly ($11.99) is a cent more than 12 monthly payments ($11.88). */
export const PRICE_USD_YEARLY: Record<PlanId, number | null> = { personal: 11.99, vip: null, business: 70 };
export const formatUsd = (n: number): string => `$${n.toFixed(2)}`;
/** Intervals a plan is sold at now: monthly and yearly for Personal and Business, none for retired VIP. */
export const offeredIntervals = (plan: PlanId): Interval[] => (isPlanForSale(plan) ? ["monthly", "yearly"] : []);
/** Keeps the chosen interval where the plan sells it, and falls back to monthly. */
export const intervalFor = (plan: PlanId, wanted: Interval): Interval => (offeredIntervals(plan).includes(wanted) ? wanted : "monthly");
export const formatRwf = (n: number): string => "RWF " + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** Every plan definition, including retired VIP so a stored selection or legacy subscription still resolves. Show FOR_SALE_PLANS to customers. */
export const PLANS: { id: PlanId; name: string; tagline: string; cta: string; badge?: string }[] = [
  { id: "personal", name: "Personal", tagline: "Complete personal money management: wallets, budgets, insights and automation.", cta: "Choose Personal", badge: "Recommended" },
  { id: "vip", name: "VIP", tagline: "No longer offered. Spaces that have it keep everything it includes.", cta: "Not available" },
  { id: "business", name: "Business", tagline: "Advanced financial management for entrepreneurs and small businesses.", cta: "Choose Business" },
];

type Cell = string | boolean;
/** `free` is the Free plan's column. `vip` is what a legacy VIP Space keeps (not sold). */
export interface Row { name: string; help?: string; free: Cell; personal: Cell; vip: Cell; business: Cell }
export interface Category { title: string; rows: Row[] }

const all = (v: Cell = true) => ({ free: v, personal: v, vip: v, business: v });

// No availability status: the owner lists every feature (see docs/first-release-planned-features.md).
export const CATEGORIES: Category[] = [
  { title: "Everyday financial management", rows: [
    { name: "Basic financial dashboard", ...all() },
    { name: "Transactions", help: "Record as many as you need on every plan.", ...all("Unlimited") },
    { name: "Transaction history", help: "Your existing history is never hidden because of your plan.", ...all("Full") },
    { name: "Supported SMS transaction capture", help: "Captures transactions from supported mobile money messages on a connected device.", ...all() },
    { name: "Search and filtering", ...all() },
  ]},
  { title: "Wallets and accounts", rows: [
    { name: "Financial wallets", free: "1", personal: "Unlimited", vip: "Unlimited", business: "Unlimited" },
    { name: "Multi-wallet intelligence", help: "Understand your activity across all wallets together instead of reviewing each one separately.", free: false, personal: true, vip: true, business: true },
  ]},
  { title: "Budgets and categories", rows: [
    { name: "Income and expense tracking", ...all() },
    { name: "Expense categories", free: "Standard", personal: "Custom", vip: "Custom", business: "Custom" },
    { name: "Monthly budgets", free: false, personal: "Unlimited", vip: "Unlimited", business: "Unlimited" },
    { name: "Savings goals", free: "1", personal: "Unlimited", vip: "Unlimited", business: "Unlimited" },
    { name: "Recurring transaction automation", free: false, personal: true, vip: true, business: true },
    { name: "Financial reminders", free: "Basic", personal: "Advanced", vip: "Advanced", business: "Advanced" },
  ]},
  { title: "Financial intelligence", rows: [
    { name: "Spending analysis", ...all() },
    { name: "Cash-flow forecasting", help: "Projects where your balance is heading based on your past activity.", free: false, personal: true, vip: true, business: true },
    { name: "Trend analysis and unusual-transaction insights", free: false, personal: true, vip: true, business: true },
    { name: "Custom analysis periods", free: false, personal: true, vip: true, business: true },
  ]},
  { title: "Reports and exports", rows: [
    { name: "CSV data export", help: "Always free, on every plan.", ...all() },
    { name: "Standard PDF statements", help: "OneLedger summaries of your records, not bank-issued statements.", free: "Credits", personal: "Credits or allowance", vip: "Credits or allowance", business: "Included" },
    { name: "Specialized reports", free: "Credits", personal: "Credits", vip: "Credits", business: "Included allowance" },
    { name: "AI financial assessments", free: "Credits", personal: "Credits", vip: "Credits", business: "Credits or allowance" },
  ]},
  { title: "Payments and utilities", rows: [
    { name: "Core payment utilities", help: "Availability depends on supported providers.", ...all("Where available") },
  ]},
  { title: "Business management", rows: [
    { name: "Business cash-flow analysis and summaries", free: false, personal: false, vip: false, business: true },
  ]},
  { title: "Team collaboration", rows: [
    { name: "Shared Space with a partner or family", help: "Share goals, an inbox and selected accounts with people you trust.", free: false, personal: false, vip: true, business: true },
    { name: "Authorised users", free: false, personal: false, vip: false, business: "Up to 3, including the owner" },
    { name: "Role-based access", free: false, personal: false, vip: true, business: true },
  ]},
];


export const planUrl = (base: string, plan: PlanId, interval: Interval) => `${base}/signup?plan=${plan}&interval=${interval}`;

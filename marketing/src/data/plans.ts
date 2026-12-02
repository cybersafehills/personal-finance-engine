// Authoritative marketing price + feature configuration. Prices are integer RWF.
// Approved: annual = exactly 12 x monthly (no discount). Do not edit without sign-off.
export type PlanId = "personal" | "vip" | "business";
export type Interval = "monthly" | "yearly";
export type Status = "available" | "rollout" | "planned";

export const MONTHLY_RWF: Record<PlanId, number> = { personal: 2500, vip: 5000, business: 10000 };
export const priceRwf = (p: PlanId, i: Interval): number => (i === "monthly" ? MONTHLY_RWF[p] : MONTHLY_RWF[p] * 12);
export const formatRwf = (n: number): string => "RWF " + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const PLANS: { id: PlanId; name: string; tagline: string; cta: string; badge?: string }[] = [
  { id: "personal", name: "Personal", tagline: "Everything you need to stay in control of your everyday finances.", cta: "Get started" },
  { id: "vip", name: "VIP", tagline: "Go beyond tracking. Understand your money and plan with confidence.", cta: "Choose VIP", badge: "Recommended" },
  { id: "business", name: "Business", tagline: "Keep your business finances organised, visible and under control.", cta: "Choose Business" },
];

type Cell = string | boolean;
export interface Row { name: string; help?: string; personal: Cell; vip: Cell; business: Cell; status: Status }
export interface Category { title: string; rows: Row[] }

// status = verified availability in the product today (see docs/marketing-pricing-audit.md).
export const CATEGORIES: Category[] = [
  { title: "Everyday financial management", rows: [
    { name: "Personal financial dashboard", personal: true, vip: true, business: true, status: "available" },
    { name: "Transaction history", help: "Your existing history is never hidden because of your plan.", personal: "Unlimited", vip: "Unlimited", business: "Unlimited", status: "available" },
    { name: "Manual transaction recording", personal: true, vip: true, business: true, status: "available" },
    { name: "Supported SMS transaction capture", help: "Captures transactions from supported mobile money messages on a connected device.", personal: true, vip: true, business: true, status: "rollout" },
    { name: "Search and filtering", personal: true, vip: true, business: true, status: "available" },
    { name: "Daily financial summaries", personal: true, vip: true, business: true, status: "planned" },
  ]},
  { title: "Wallets and accounts", rows: [
    { name: "Wallets / financial accounts", personal: "Up to 5", vip: "Unlimited", business: "Unlimited", status: "available" },
    { name: "Multi-wallet intelligence", help: "Understand your activity across all wallets together instead of reviewing each one separately.", personal: false, vip: true, business: true, status: "planned" },
  ]},
  { title: "Budgets and savings", rows: [
    { name: "Income and expense tracking", personal: true, vip: true, business: true, status: "available" },
    { name: "Transaction categories", personal: "Unlimited", vip: "Unlimited", business: "Unlimited", status: "available" },
    { name: "Active budgets", personal: "Up to 5", vip: "Unlimited", business: "Unlimited", status: "available" },
    { name: "Active savings goals", personal: "Up to 3", vip: "Unlimited", business: "Unlimited", status: "available" },
    { name: "Recurring transaction tracking", personal: "Basic", vip: "Advanced", business: "Advanced", status: "available" },
  ]},
  { title: "Financial intelligence", rows: [
    { name: "Spending analysis", personal: "Basic", vip: "Advanced patterns", business: "Advanced patterns", status: "available" },
    { name: "Merchant and contact intelligence", personal: "Basic", vip: "Advanced", business: "Advanced", status: "available" },
    { name: "Cash-flow forecasting", help: "Projects where your balance is heading based on your past activity.", personal: false, vip: true, business: true, status: "rollout" },
    { name: "Trend analysis and unusual-transaction insights", personal: false, vip: true, business: true, status: "planned" },
    { name: "Custom analysis periods", personal: false, vip: true, business: true, status: "planned" },
  ]},
  { title: "Reports and exports", rows: [
    { name: "Financial reports", personal: "Basic", vip: "More detailed", business: "Business reports", status: "available" },
    { name: "PDF and CSV exports", personal: "Supported formats", vip: "Enhanced", business: "Business exports", status: "available" },
  ]},
  { title: "Payments and utilities", rows: [
    { name: "Core payment utilities", help: "Availability depends on supported providers.", personal: "Where available", vip: "Advanced, where supported", business: "Advanced, where supported", status: "rollout" },
  ]},
  { title: "Automation", rows: [
    { name: "Advanced financial automation", personal: false, vip: true, business: true, status: "planned" },
  ]},
  { title: "Business management", rows: [
    { name: "Dedicated business workspace", help: "Keeps business money separate from personal money.", personal: false, vip: false, business: true, status: "available" },
    { name: "Business wallets and categorisation", personal: false, vip: false, business: true, status: "available" },
    { name: "Business cash-flow analysis and summaries", personal: false, vip: false, business: true, status: "planned" },
    { name: "Customer and merchant intelligence", personal: false, vip: false, business: true, status: "planned" },
  ]},
  { title: "Team collaboration", rows: [
    { name: "Shared Space with a partner or family", help: "Share goals, an inbox and selected accounts with people you trust.", personal: false, vip: true, business: true, status: "available" },
    { name: "Authorised users", personal: false, vip: false, business: "Up to 3", status: "planned" },
    { name: "Role-based access", personal: false, vip: false, business: true, status: "rollout" },
  ]},
];

export const STATUS_LABEL: Record<Status, string> = { available: "Available", rollout: "Limited rollout", planned: "Planned" };

export const planUrl = (base: string, plan: PlanId, interval: Interval) => `${base}/signup?plan=${plan}&interval=${interval}`;

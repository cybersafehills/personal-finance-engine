import { AI_PLAN_MONTHLY_LIMIT, CREDIT_COSTS, PRICING_POLICY, PUBLIC_PLAN_IDS, COUNT_LABELS, CREDIT_LABELS, priceUsdCents, formatUsd, type PublicPlanId, type CountKind, type CreditKind } from "../../../web/shared/pricing-policy.ts";
export { priceUsdCents, formatUsd };
// Public comparison rows derive from the shared USD pricing policy.
// Preserve the legacy integer RWF history for existing provider quotes and audit records.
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
export const offeredIntervals = (plan: PlanId): Interval[] => INTERVAL_ORDER.filter((i) => priceUsdCents(plan, i) !== null);
/** Keeps the chosen interval where the plan sells it, and falls back to monthly. */
export const intervalFor = (plan: PlanId, wanted: Interval): Interval => (priceUsdCents(plan, wanted) === null ? "monthly" : wanted);
export const formatRwf = (n: number): string => "RWF " + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const PLANS: { id: PlanId; name: string; tagline: string; cta: string; badge?: string }[] = [
  { id: "personal", name: "Personal", tagline: "Everything you need to stay in control of your everyday finances.", cta: "Get started" },
  { id: "vip", name: "Personal Plus", tagline: "Go beyond tracking. Understand your money and plan with confidence.", cta: "Choose Personal Plus", badge: "Recommended" },
  { id: "business", name: "Business", tagline: "Keep your business finances organised, visible and under control.", cta: "Choose Business" },
];

export const PUBLIC_PLANS: { id: PublicPlanId; name: string; tagline: string; cta: string; badge?: string }[] = [
  { id: "free" as const, name: "Free", tagline: "Track one wallet and understand your daily finances.", cta: "Get started free" },
  ...PLANS,
];
type Cell = string | boolean;
export type Row = { name: string; help?: string } & Record<PublicPlanId, Cell>;
export interface Category { title: string; rows: Row[] }
function included(name: string): Row { return { name, free: true, personal: true, vip: true, business: true }; }
function paid(name: string, personal: boolean, vip: boolean, business: boolean): Row { return { name, free: false, personal, vip, business }; }
function count(kind: CountKind, help?: string): Row {
  const values = Object.fromEntries(PUBLIC_PLAN_IDS.map(id => {
    const value = PRICING_POLICY[id].counts[kind];
    return [id, value === null ? "Unlimited" : value === 0 ? false : String(value)];
  })) as Record<PublicPlanId, Cell>;
  return { name: COUNT_LABELS[kind], help, ...values };
}
// Plan credits; each row says whether the plan can spend credits on it.
function credit(kind: CreditKind): Row {
  const values = Object.fromEntries(PUBLIC_PLAN_IDS.map(id => [id, PRICING_POLICY[id].credits[kind] > 0])) as Record<PublicPlanId, Cell>;
  return { name: CREDIT_LABELS[kind], ...values };
}
function creditsPerMonth(): Row {
  const values = Object.fromEntries(PUBLIC_PLAN_IDS.map(id => [id, `${PRICING_POLICY[id].planCredits.toLocaleString("en-US")}/month`])) as Record<PublicPlanId, Cell>;
  return { name: "Credits", help: `Shared by the Space and used first. A report, statement or lender summary uses ${CREDIT_COSTS.reports}; a detailed statement or bill extraction ${CREDIT_COSTS.statements_detailed}; a financial pack ${CREDIT_COSTS.packs}; an accountant package ${CREDIT_COSTS.accountant}; an AI insight ${CREDIT_COSTS.ai}, up to ${AI_PLAN_MONTHLY_LIMIT} a month from plan credits.`, ...values };
}
export const CATEGORIES: Category[] = [
  { title: "Everyday financial management", rows: [
    included("Personal financial dashboard"), included("Unlimited transaction history"), included("Manual transaction recording"),
    included("Supported SMS transaction capture"), included("Search and filtering"), included("Daily financial summaries"),
    included("Security, data access and export"), included("Recurring transaction tracking"), included("Manual statement import"),
  ] },
  { title: "Wallets and accounts", rows: [count("wallets"), count("sources"), count("rules"), count("templates"), paid("Multi-wallet intelligence", false, true, true)] },
  { title: "Budgets and savings", rows: [included("Income and expense tracking"), included("Unlimited transaction categories"), count("budgets"), count("goals")] },
  { title: "Financial intelligence", rows: [included("Spending analysis"), included("Merchant and contact directory"),
    paid("Cash-flow forecasting", false, true, true), paid("Trend analysis and unusual-transaction insights", false, true, true),
    paid("Custom analysis periods", false, true, true), credit("ai")] },
  { title: "Reports and statements", rows: [creditsPerMonth(), credit("reports"), credit("statements"), credit("packs"), count("schedules"), count("email_recipients"), included("PDF and CSV downloads and data exports")] },
  { title: "Payments and utilities", rows: [included("Core payment utilities (where supported)"), included("Save On fee savings"), included("Payment requests")] },
  { title: "Bills and business management", rows: [credit("extractions"), paid("Bill and invoice review and matching", false, true, true), paid("Business cash-flow analysis and summaries", false, false, true), paid("Business approvals and reconciliation", false, false, true), credit("accountant")] },
  { title: "Team collaboration", rows: [paid("Shared Space with a partner or family", false, true, false), count("members"), paid("Role-based access", false, true, true)] },
];

export const planUrl = (base: string, plan: PlanId, interval: Interval) => `${base}/signup?plan=${plan}&interval=${interval}`;

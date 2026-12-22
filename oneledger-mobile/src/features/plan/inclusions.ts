import { getMessages } from "@/i18n";
import { CREDIT_LABELS, PRICING_POLICY, type CountKind, type CreditKind, type PublicPlanId } from "../../../../web/shared/pricing-policy";
import { CATEGORIES } from "./catalog";
import { planCreditUses, planMonthlyCredits } from "./credit-balance";
import { compareRow } from "./words";

/** A Feather icon name. */
export type Inclusion = { icon: string; text: string };

const FEATURE_ICONS: Record<string, string> = {
  "Multi-wallet intelligence": "layers",
  "Cash-flow forecasting": "trending-up",
  "Trend analysis and unusual-transaction insights": "activity",
  "Custom analysis periods": "calendar",
  "Business cash-flow analysis and summaries": "bar-chart-2",
  "Shared Space with a partner or family": "home",
  "Role-based access": "shield",
};
/**
 * What this app has no screen for: it is done on the website, so it is never sold on the plan
 * screen (App Review 2.3, 3.1.2). Take a name out once the app can open it.
 */
export const WEB_ONLY_USES: ReadonlySet<CreditKind> = new Set(["packs", "accountant"]);
/**
 * What build 4 cannot give a subscriber, so it is not sold or priced on the plan screens (App Review
 * 2.3): reading a bill needs the outside AI service, which is off for 1.0, and AI Insights is not
 * open to everyone yet. Take a name out when the feature is on for every subscriber.
 */
export const NOT_OFFERED_USES: ReadonlySet<CreditKind> = new Set(["ai", "extractions"]);
export const WEB_ONLY_LIMITS: ReadonlySet<CountKind> = new Set(["schedules", "templates"]);
const WEB_ONLY_FEATURES = new Set<string>(["Bill and invoice review and matching", "Business approvals and reconciliation"]);
const CREDIT_ROW_NAMES = new Set<string>([...Object.values(CREDIT_LABELS), "Credits"]);

/** "a, b and c" in the current language. */
function joined(items: string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${getMessages().paid.includes.and} ${items[items.length - 1]}`;
}

/**
 * What a plan includes in this app, and only that: no "not included", no zeros. Built from the pricing policy
 * and the shared feature table, so the numbers never drift from what the server enforces.
 */
export function planInclusions(plan: PublicPlanId): Inclusion[] {
  const w = getMessages().paid.includes;
  const { counts } = PRICING_POLICY[plan];
  const out: Inclusion[] = [];
  if (counts.wallets === null && counts.budgets === null && counts.goals === null) out.push({ icon: "credit-card", text: w.unlimitedWallets });
  else {
    if (counts.wallets !== null && counts.wallets > 0) out.push({ icon: "credit-card", text: w.wallets(counts.wallets) });
    if ((counts.budgets ?? 1) > 0 || (counts.goals ?? 1) > 0) out.push({ icon: "target", text: w.budgetsGoals(counts.budgets, counts.goals) });
  }
  const uses = planCreditUses(plan).filter(kind => !WEB_ONLY_USES.has(kind) && !NOT_OFFERED_USES.has(kind));
  if (uses.length) out.push({ icon: "zap", text: w.credits(planMonthlyCredits(plan), joined(uses.map(kind => w.uses[kind]))) });
  if (counts.members !== null && counts.members > 1) out.push({ icon: "users", text: plan === "business" ? w.team(counts.members) : w.share(counts.members) });
  out.push({ icon: "clock", text: w.history });
  if (counts.sources !== null && counts.sources > 0) out.push({ icon: "link", text: w.sources(counts.sources) });
  for (const row of CATEGORIES.flatMap(c => c.rows)) {
    if (row.free !== false || row[plan] !== true || CREDIT_ROW_NAMES.has(row.name) || WEB_ONLY_FEATURES.has(row.name)) continue;
    out.push({ icon: FEATURE_ICONS[row.name] ?? "star", text: compareRow(row.name) });
  }
  return out;
}

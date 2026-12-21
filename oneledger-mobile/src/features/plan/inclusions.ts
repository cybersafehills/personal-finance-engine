import { getMessages } from "@/i18n";
import { CREDIT_LABELS, PRICING_POLICY, type PublicPlanId } from "../../../../web/shared/pricing-policy";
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
  "Bill and invoice review and matching": "file-text",
  "Business cash-flow analysis and summaries": "bar-chart-2",
  "Business approvals and reconciliation": "check-square",
  "Shared Space with a partner or family": "home",
  "Role-based access": "shield",
};
const CREDIT_ROW_NAMES = new Set<string>([...Object.values(CREDIT_LABELS), "Credits"]);

/** "a, b and c" in the current language. */
function joined(items: string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${getMessages().paid.includes.and} ${items[items.length - 1]}`;
}

/**
 * What a plan includes, and only that: no "not included", no zeros. Built from the pricing policy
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
  const uses = planCreditUses(plan);
  if (uses.length) out.push({ icon: "zap", text: w.credits(planMonthlyCredits(plan), joined(uses.map(kind => w.uses[kind]))) });
  if (counts.members !== null && counts.members > 1) out.push({ icon: "users", text: plan === "business" ? w.team(counts.members) : w.share(counts.members) });
  out.push({ icon: "clock", text: w.history });
  if (counts.sources !== null && counts.sources > 0) out.push({ icon: "link", text: w.sources(counts.sources) });
  for (const row of CATEGORIES.flatMap(c => c.rows)) {
    if (row.free !== false || row[plan] !== true || CREDIT_ROW_NAMES.has(row.name)) continue;
    out.push({ icon: FEATURE_ICONS[row.name] ?? "star", text: compareRow(row.name) });
  }
  return out;
}

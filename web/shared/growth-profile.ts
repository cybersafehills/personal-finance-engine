import { intervalFor, priceRwf, type Interval, type PlanId } from "../../marketing/src/data/plans";
import { reconcileAnswers, sanitizeAnswers, type Answers } from "./growth-flow";
import { parseHandoff, type Attribution } from "./growth-attribution";

export type Selection = { plan: PlanId; interval: Interval };
export type SelectionSource = "explicit" | "marketing" | "recommended";
export type PaywallContext = "onboarding" | "marketing" | "settings" | "upgrade" | "limit" | "expired" | "reactivation" | "trial";
export type GrowthProfile = {
  userId?: string;
  answers: Answers; acquisition: Attribution; selection: Selection | null;
  source: SelectionSource; analyticsConsent: boolean; paywallSeen: boolean;
};

export function parseSelection(raw: unknown): Selection | null {
  if (!raw || typeof raw !== "object") return null;
  const { plan, interval } = raw as Record<string, unknown>;
  if (!["personal", "vip", "business"].includes(String(plan)) || !["weekly", "monthly", "yearly"].includes(String(interval))) return null;
  const selected = { plan: plan as PlanId, interval: intervalFor(plan as PlanId, interval as Interval) };
  return priceRwf(selected.plan, selected.interval) === null ? null : selected;
}

export function parseGrowthProfile(raw: unknown): GrowthProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const acquisition = row.acquisition && typeof row.acquisition === "object" ? row.acquisition as Attribution : {};
  return {
    userId: typeof row.user_id === "string" ? row.user_id : undefined,
    answers: reconcileAnswers(sanitizeAnswers(row.answers)), acquisition,
    selection: parseSelection(row.selection),
    source: row.selection_source === "explicit" || row.selection_source === "marketing" ? row.selection_source : "recommended",
    analyticsConsent: row.analytics_consent === true,
    paywallSeen: typeof row.paywall_seen_at === "string",
  };
}

export const paywallContext = (value: unknown): PaywallContext =>
  typeof value === "string" && ["onboarding", "marketing", "settings", "upgrade", "limit", "expired", "reactivation", "trial"].includes(value) ? value as PaywallContext : "settings";

/** Approved display mapping; this does not migrate stored tiers or alter feature rights. */
export function commercialPlanLabel(tier: string): string {
  return ({ free: "Free", personal_plus: "Personal", household: "Personal Plus", business: "Business" } as Record<string,string>)[tier] ?? "Plan unavailable";
}

/** Only intent, never a price, identity, redirect, permission or payment credential. */
export function handoffQuery(raw: Record<string, unknown>): string {
  const query = new URLSearchParams();
  for (const key of ["plan", "interval", "utm_source", "utm_medium", "utm_campaign", "ref"]) {
    if (typeof raw[key] === "string") query.set(key, raw[key]);
  }
  const handoff = parseHandoff(query.toString(), "marketing");
  const clean = new URLSearchParams();
  if (handoff.selection) { clean.set("plan", handoff.selection.plan); clean.set("interval", handoff.selection.interval); }
  for (const [key, name] of [["source", "utm_source"], ["medium", "utm_medium"], ["campaign", "utm_campaign"], ["referral", "ref"]] as const) {
    const value = handoff.attribution[key]; if (value) clean.set(name, value);
  }
  return clean.toString();
}

/** Suppress completed actions using genuine records; suggestions never create records. */
/** Steps for the phone app's Home. Every route must be a screen of the phone app (checked by src/__tests__/routes.test.ts). */
export function activationTasks(answers: Answers, facts: { wallets: number; transactions: number; budgets: number; goals: number }) {
  const tasks: { title: string; detail: string; route: string }[] = [];
  if (facts.wallets === 0) tasks.push({ title: "Add your first wallet", detail: answers.providers?.includes("mtn_momo") ? "Start with your MTN MoMo wallet." : answers.providers?.includes("bank") ? "Start with a bank wallet." : "Choose an account you use. Add only a balance you know.", route: "/wallets" });
  else if (facts.transactions === 0) tasks.push({ title: "Record your first transaction", detail: "Record real income or spending to start your financial picture.", route: "/add-transaction" });
  if (facts.budgets === 0 && (answers.challenges?.includes("stay_in_budget") || answers.goals?.includes("spend_intentionally"))) tasks.push({ title: "Make your first budget", detail: "Set an amount that works for you.", route: "/budgets" });
  if (facts.goals === 0 && (answers.goals?.includes("save_more") || answers.challenges?.includes("save_consistently"))) tasks.push({ title: "Set a savings goal", detail: "Choose a goal and your own target.", route: "/goals" });
  return tasks.slice(0, 3);
}

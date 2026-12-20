/** Public plan policy. Keep persisted billing product keys stable for purchases and restores. */
export const PUBLIC_PLAN_IDS = ["free", "personal", "vip", "business"] as const;
export type PublicPlanId = (typeof PUBLIC_PLAN_IDS)[number];
export type PaidPlanId = Exclude<PublicPlanId, "free">;
export type CreditKind = "reports" | "statements" | "ai" | "packs" | "extractions" | "accountant";
export type CountKind = "wallets" | "budgets" | "goals" | "members" | "sources" | "rules" | "schedules" | "templates" | "email_recipients";

export const PRICING_POLICY: Record<PublicPlanId, {
  name: string;
  monthlyCents: number;
  yearlyCents: number;
  counts: Record<CountKind, number | null>;
  /** What the plan can spend credits on: zero means not available. Counts from the handoff; only "> 0" matters now. */
  credits: Record<CreditKind, number>;
  /** Plan credits a month, shared by the Space (mirrors pricing_plan_policy.plan_credits). */
  planCredits: number;
  /** Plan credits during the 7-day trial, when the plan has one (pricing_plan_policy.trial_plan_credits). */
  trialPlanCredits: number | null;
}> = {
  free: {
    name: "Free", monthlyCents: 0, yearlyCents: 0,
    counts: { wallets: 1, budgets: 0, goals: 0, members: 1, sources: 1, rules: 5, schedules: 0, templates: 1, email_recipients: 0 },
    credits: { reports: 4, statements: 1, ai: 0, packs: 0, extractions: 0, accountant: 0 },
    planCredits: 50, trialPlanCredits: null,
  },
  personal: {
    name: "Personal", monthlyCents: 99, yearlyCents: 999,
    counts: { wallets: 5, budgets: 5, goals: 3, members: 1, sources: 5, rules: 25, schedules: 1, templates: 5, email_recipients: 1 },
    credits: { reports: 12, statements: 5, ai: 0, packs: 0, extractions: 0, accountant: 0 },
    planCredits: 250, trialPlanCredits: 60,
  },
  vip: {
    name: "Personal Plus", monthlyCents: 249, yearlyCents: 2499,
    counts: { wallets: null, budgets: null, goals: null, members: 5, sources: 15, rules: 100, schedules: 3, templates: 20, email_recipients: 1 },
    credits: { reports: 31, statements: 20, ai: 12, packs: 5, extractions: 10, accountant: 0 },
    planCredits: 1200, trialPlanCredits: 250,
  },
  business: {
    name: "Business", monthlyCents: 599, yearlyCents: 5999,
    counts: { wallets: null, budgets: null, goals: null, members: 3, sources: 30, rules: 200, schedules: 6, templates: 50, email_recipients: 3 },
    credits: { reports: 93, statements: 50, ai: 0, packs: 15, extractions: 20, accountant: 5 },
    planCredits: 2500, trialPlanCredits: null,
  },
};

/**
 * Credits one use costs. Mirrors public.credit_costs (20270325000000), which is what is charged;
 * the server also sends the live figures in pricing_credit_status().costs.
 */
export const CREDIT_COSTS = {
  reports: 10, statements: 10, statements_detailed: 20, lender_summary: 10,
  ai: 80, packs: 30, extractions: 20, accountant: 50,
} as const;
/** Most AI insights a month paid from plan credits; more need the person's own credits. */
export const AI_PLAN_MONTHLY_LIMIT = 12;
/** Credits of one use of a kind (a standard statement for "statements"). */
export const creditCost = (kind: CreditKind): number => CREDIT_COSTS[kind];
/**
 * The costs and AI limit to show: the server's (credit_costs, editable by staff) when a status was
 * loaded, else the defaults above.
 */
export function shownCosts(status?: Pick<CreditStatus, "costs" | "ai_plan_limit"> | null): { costs: typeof CREDIT_COSTS; aiLimit: number } {
  const costs = { ...CREDIT_COSTS };
  for (const k of Object.keys(costs) as (keyof typeof CREDIT_COSTS)[]) {
    const v = status?.costs?.[k];
    if (typeof v === "number" && v > 0) (costs as Record<string, number>)[k] = v;
  }
  const aiLimit = typeof status?.ai_plan_limit === "number" ? status.ai_plan_limit : AI_PLAN_MONTHLY_LIMIT;
  return { costs, aiLimit };
}

export const CREDIT_LABELS: Record<CreditKind, string> = {
  reports: "Financial reports", statements: "Financial statements", ai: "AI Insights",
  packs: "Financial packs", extractions: "Bill and invoice extractions", accountant: "Accountant packages",
};
export const COUNT_LABELS: Record<CountKind, string> = {
  wallets: "Active wallets", budgets: "Active budgets", goals: "Active savings goals", members: "People (including owner)",
  sources: "Connected sources", rules: "Custom categorization rules", schedules: "Statement schedules",
  templates: "Import mapping templates", email_recipients: "Report email recipients",
};
export const TRIAL_CREDITS: Record<"personal" | "vip", Record<CreditKind, number>> = {
  personal: { reports: 3, statements: 1, ai: 0, packs: 0, extractions: 0, accountant: 0 },
  vip: { reports: 7, statements: 4, ai: 3, packs: 1, extractions: 0, accountant: 0 },
};

export function publicPlanForStored(stored: string): PublicPlanId {
  if (stored === "personal_plus") return "personal";
  if (stored === "household") return "vip";
  if (stored === "business") return "business";
  return "free";
}
export function priceUsdCents(plan: PublicPlanId, interval: string): number | null {
  if (interval === "monthly") return PRICING_POLICY[plan].monthlyCents;
  if (interval === "yearly") return PRICING_POLICY[plan].yearlyCents;
  return null;
}
export const formatUsd = (cents: number): string => `$${(cents / 100).toFixed(cents === 0 ? 0 : 2)}`;

/** Uses left this cycle for one kind; `cost` is credits per use (20270325000000). */
export type CreditBalance = { limit: number; used: number; remaining: number; cost?: number };
export type CreditStatus = {
  plan: string; enforced: boolean; refresh_at: string; credits: Record<CreditKind, CreditBalance>;
  /**
   * In credits (20270325000000): the Space's plan credits this month, plus the caller's own bought
   * and reward credits ("bought"), which only they can spend.
   */
  balance?: { plan_total: number; plan_remaining: number; bought: number; remaining: number };
  costs?: Partial<Record<keyof typeof CREDIT_COSTS, number>>;
  ai_plan_limit?: number | null;
};
/** What a plan can spend credits on: the kinds it has any amount for. */
export const creditUses = (credits: Record<CreditKind, number>): CreditKind[] => (Object.keys(credits) as CreditKind[]).filter((k) => credits[k] > 0);

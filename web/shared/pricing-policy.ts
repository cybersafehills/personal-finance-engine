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
  credits: Record<CreditKind, number>;
}> = {
  free: {
    name: "Free", monthlyCents: 0, yearlyCents: 0,
    counts: { wallets: 1, budgets: 0, goals: 0, members: 1, sources: 1, rules: 5, schedules: 0, templates: 1, email_recipients: 0 },
    credits: { reports: 4, statements: 1, ai: 0, packs: 0, extractions: 0, accountant: 0 },
  },
  personal: {
    name: "Personal", monthlyCents: 99, yearlyCents: 999,
    counts: { wallets: 5, budgets: 5, goals: 3, members: 1, sources: 5, rules: 25, schedules: 1, templates: 5, email_recipients: 1 },
    credits: { reports: 12, statements: 5, ai: 0, packs: 0, extractions: 0, accountant: 0 },
  },
  vip: {
    name: "Personal Plus", monthlyCents: 249, yearlyCents: 2499,
    counts: { wallets: null, budgets: null, goals: null, members: 5, sources: 15, rules: 100, schedules: 3, templates: 20, email_recipients: 1 },
    credits: { reports: 31, statements: 20, ai: 12, packs: 5, extractions: 10, accountant: 0 },
  },
  business: {
    name: "Business", monthlyCents: 599, yearlyCents: 5999,
    counts: { wallets: null, budgets: null, goals: null, members: 3, sources: 30, rules: 200, schedules: 6, templates: 50, email_recipients: 3 },
    credits: { reports: 93, statements: 50, ai: 0, packs: 15, extractions: 20, accountant: 5 },
  },
};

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

export type CreditBalance = { limit: number; used: number; remaining: number };
export type CreditStatus = {
  plan: string; enforced: boolean; refresh_at: string; credits: Record<CreditKind, CreditBalance>;
  /** Credits earned by inviting friends, spent once a monthly allowance is used up. */
  referral_credits?: { remaining: number; next_expiry: string | null };
};
/** For Plan & billing: what friend credits are left and what they pay for, or null. */
export const friendCreditsLine = (s: Pick<CreditStatus, "referral_credits"> | null | undefined): string | null =>
  s?.referral_credits?.remaining ? `Plus ${s.referral_credits.remaining} ${s.referral_credits.remaining === 1 ? "credit" : "credits"} from inviting friends, used once a monthly allowance above runs out.` : null;
/** " · 5 more from friends", or nothing. */
export const friendCreditsNote = (s: Pick<CreditStatus, "referral_credits"> | null | undefined): string =>
  s?.referral_credits?.remaining ? ` · ${s.referral_credits.remaining} more from friends` : "";

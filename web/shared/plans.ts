// Entitlements & plan tiers - the single source of truth for the
// tier -> capability map (ADR 0015 / master prompt section 52). Pure and
// framework-free so it is unit-testable and importable from both server
// and (future) client code. The SQL side (20261202000000) only STORES a
// workspace's plan; it never encodes this map.
//
// Guardrail (assessment section 7): an entitlement gates automation
// volume, collaboration, and operational control ONLY. A user's own
// ledger, data export, account deletion, and security are NEVER behind a
// plan - do not add such an entitlement here. Recording transactions is
// never behind a plan either: every plan has unlimited transactions
// (owner decision, 18 December 2026).
//
// 2027 catalogue (owner decision, 18 December 2026): three public plans.
//   free          Free      $0         1 wallet, no monthly budgets
//   personal_plus Personal  $0.99/mo   budgets, insights, automation
//   business      Business  $5.99/mo   Personal + sharing, teams, business operations
//   household     VIP       retired    no longer sold; anyone who holds it keeps what it gave

export const PLANS = [
  "free",
  "personal_plus",
  "household",
  "business",
] as const;
export type Plan = (typeof PLANS)[number];

export function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && (PLANS as readonly string[]).includes(value);
}

export const ENTITLEMENTS = [
  // Automation volume.
  "automated_ingestion",
  "multiple_sources",
  "categorization_rules",
  "scheduled_reports",
  "extended_history",
  // Personal and Business (2027 catalogue).
  "monthly_budgets",
  "custom_categories",
  "recurring_automation",
  "advanced_reminders",
  // Advanced insights: Personal and Business since the 2027 catalogue (were VIP and Business).
  "cash_flow_forecast",
  "multi_wallet_insights",
  "trend_insights",
  "custom_analysis_periods",
  // Reserved, nothing uses it: not sold in version 1 (docs/future-work/plan-features-later.md).
  "advanced_automation",
  // Collaboration.
  "shared_space",
  "space_members",
  "shared_goals",
  "shared_inbox",
  "source_sharing",
  // Operational control.
  "business_cash_flow",
  "multi_account_workspace",
  "finance_roles",
  "approvals",
  "bills",
  "reconciliation",
  "professional_reports",
  "audit_retention",
] as const;
export type Entitlement = (typeof ENTITLEMENTS)[number];

const PERSONAL_PLUS: Entitlement[] = [
  "automated_ingestion",
  "multiple_sources",
  "categorization_rules",
  "scheduled_reports",
  "extended_history",
  "monthly_budgets",
  "custom_categories",
  "recurring_automation",
  "advanced_reminders",
  "cash_flow_forecast",
  "multi_wallet_insights",
  "trend_insights",
  "custom_analysis_periods",
];

// Household is the retired VIP plan. It is no longer sold, but a Space that holds it (a grant or a
// legacy subscription) keeps everything it had: Personal plus sharing.
const HOUSEHOLD: Entitlement[] = [
  ...PERSONAL_PLUS,
  "advanced_automation",
  "shared_space",
  "space_members",
  "shared_goals",
  "shared_inbox",
  "source_sharing",
  // Shared Spaces already have owner, admin, member and viewer roles.
  "finance_roles",
];

const BUSINESS: Entitlement[] = [
  ...HOUSEHOLD,
  "business_cash_flow",
  "multi_account_workspace",
  "approvals",
  "bills",
  "reconciliation",
  "professional_reports",
  "audit_retention",
];

// Higher tiers are supersets of lower ones, but the tiers are not
// otherwise ordered (Household and Personal Plus are parallel products).
const PLAN_ENTITLEMENTS: Record<Plan, readonly Entitlement[]> = {
  free: [],
  personal_plus: PERSONAL_PLUS,
  household: HOUSEHOLD,
  business: BUSINESS,
};

export function planEntitlements(plan: Plan): readonly Entitlement[] {
  return PLAN_ENTITLEMENTS[plan];
}

export function planHasEntitlement(plan: Plan, entitlement: Entitlement): boolean {
  return PLAN_ENTITLEMENTS[plan].includes(entitlement);
}

export function planLabel(plan: Plan): string {
  switch (plan) {
    case "free":
      return "Free";
    case "personal_plus":
      return "Personal";
    case "household":
      return "VIP";
    case "business":
      return "Business";
  }
}

/**
 * The lowest plan that grants an entitlement - for "upgrade to X to
 * unlock this" messaging. Returns null for an entitlement no plan grants
 * (shouldn't happen; defensive).
 */
export function lowestPlanFor(entitlement: Entitlement): Plan | null {
  return PLANS.find((p) => planHasEntitlement(p, entitlement)) ?? null;
}

/** The plans offered to new customers, in display order. VIP (household) is retired. */
export const PUBLIC_PLANS = ["free", "personal_plus", "business"] as const satisfies readonly Plan[];
export type PublicPlan = (typeof PUBLIC_PLANS)[number];

/** Approved monthly list prices in US cents (owner, 18 December 2026). Stores charge their own local price. */
export const MONTHLY_PRICE_USD_CENTS: Record<PublicPlan, number> = {
  free: 0,
  personal_plus: 99,
  business: 599,
};

/** Approved yearly list prices in US cents (owner, 18 December 2026). Personal yearly ($11.99) is a cent more than 12 monthly payments ($11.88). */
export const YEARLY_PRICE_USD_CENTS: Record<PublicPlan, number> = {
  free: 0,
  personal_plus: 1199,
  business: 7000,
};

export function formatUsdMonthly(cents: number): string {
  return cents === 0 ? "$0" : `$${(cents / 100).toFixed(2)}/month`;
}

export function formatUsdYearly(cents: number): string {
  return cents === 0 ? "$0" : `$${(cents / 100).toFixed(2)}/year`;
}

/** What each plan is for, as shown on the web's and the app's plan pages. */
export const PLAN_COPY: Record<
  Plan,
  { blurb: string; includes: string[] }
> = {
  free: {
    blurb: "A starter for one personal ledger, free for as long as you like.",
    includes: [
      "1 wallet",
      "Unlimited transactions and full history",
      "Basic dashboard and reminders",
      "CSV export, always free",
      "PDF statements, reports and AI assessments with credits",
    ],
  },
  personal_plus: {
    blurb: "Complete personal money management.",
    includes: [
      "Unlimited wallets and monthly budgets",
      "Custom categories and recurring automation",
      "Advanced insights: forecasting, trends, unusual payments",
      "Advanced reminders",
      "PDF statements with credits or an included allowance",
    ],
  },
  household: {
    blurb: "No longer offered. Spaces that have it keep everything it includes.",
    includes: [
      "Everything in Personal",
      "A shared Space with members and roles",
    ],
  },
  business: {
    blurb: "Advanced financial management for a business.",
    includes: [
      "Everything in Personal",
      "Business workspace, reporting and cash-flow analysis",
      "Team collaboration: up to 3 people, including you, with roles",
      "Approvals, bills and reconciliation",
      "Standard PDF statements included",
    ],
  },
};

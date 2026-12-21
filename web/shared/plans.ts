// Entitlements & plan tiers - the single source of truth for the
// tier -> capability map (ADR 0015 / master prompt section 52). Pure and
// framework-free so it is unit-testable and importable from both server
// and (future) client code. The SQL side (20261202000000) only STORES a
// workspace's plan; it never encodes this map.
//
// Guardrail (assessment section 7): an entitlement gates automation
// volume, collaboration, and operational control ONLY. A user's own
// ledger, data export, account deletion, and security are NEVER behind a
// plan - do not add such an entitlement here.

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
  // Advanced deterministic insights are shared by Personal Plus and Business.
  "cash_flow_forecast",
  "multi_wallet_insights",
  "trend_insights",
  "custom_analysis_periods",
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
  "ai_financial_commentary",
  "document_extraction",
  "audit_retention",
] as const;
export type Entitlement = (typeof ENTITLEMENTS)[number];

const FREE: Entitlement[] = ["automated_ingestion", "categorization_rules", "extended_history"];
const PERSONAL_PLUS: Entitlement[] = [
  ...FREE,
  "multiple_sources",
  "scheduled_reports",
];

// The persisted Household tier is sold as Personal Plus; the stored ID stays stable.
const HOUSEHOLD: Entitlement[] = [
  ...PERSONAL_PLUS,
  "cash_flow_forecast",
  "multi_wallet_insights",
  "trend_insights",
  "custom_analysis_periods",
  "document_extraction",
  "ai_financial_commentary",
  "shared_space",
  "space_members",
  "shared_goals",
  "shared_inbox",
  "source_sharing",
  // Shared Spaces already have owner, admin, member and viewer roles.
  "finance_roles",
];

const BUSINESS: Entitlement[] = [
  ...HOUSEHOLD.filter(entitlement => entitlement !== "ai_financial_commentary" && entitlement !== "shared_space"),
  "business_cash_flow",
  "multi_account_workspace",
  "approvals",
  "bills",
  "reconciliation",
  "professional_reports",
  "audit_retention",
];

// Business uses distinct organization capabilities. AI commentary and household collaboration
// are only granted by Personal Plus.
const PLAN_ENTITLEMENTS: Record<Plan, readonly Entitlement[]> = {
  free: FREE,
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
      return "Personal Plus";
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

/** What each plan is for, as shown on the web's and the app's plan pages. */
export const PLAN_COPY: Record<
  Plan,
  { blurb: string; includes: string[] }
> = {
  free: {
    blurb: "Track everyday finances with one active wallet.",
    includes: [
      "1 Personal Space",
      "Manual entry, automatic tracking and statement import",
      "One active wallet and one connected source",
      "Full ledger, review, security, and data export",
    ],
  },
  personal_plus: {
    blurb: "For automating a busy personal ledger.",
    includes: [
      "Automatic transaction capture",
      "Multiple connected sources",
      "Categorisation rules and scheduled reports",
      "Extended history",
    ],
  },
  household: {
    blurb: "For running money with a partner or family.",
    includes: [
      "A shared Household Space for up to five people",
      "12 AI Insights and 10 bill extractions per month",
      "Members, roles, and per-account sharing",
      "Shared goals and a shared Inbox",
      "Cash-flow forecasting, trend and unusual-payment insights, custom analysis periods",
    ],
  },
  business: {
    blurb: "For an organisation's finance operations.",
    includes: [
      "Multi-account organisations and finance roles",
      "Approvals, Bills, and reconciliation",
      "Professional reports and audit retention",
    ],
  },
};

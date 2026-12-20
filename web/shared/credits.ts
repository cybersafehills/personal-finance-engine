// OneLedger Credits: shared, framework-free types and wording for web and the app.
//
// Credits are internal, non-transferable entitlements for OneLedger digital services. They are
// not money, cannot be cashed out and never pay for recording transactions or exporting CSV.
// The database (migration 20270325000000) is the only authority on balances and charges; nothing
// here grants, prices or spends anything.

export const CREDIT_SERVICES = ["pdf_statement", "specialized_report", "ai_assessment"] as const;
export type CreditService = (typeof CREDIT_SERVICES)[number];

export const CREDIT_ORIGINS = ["promotional", "referral", "subscription", "purchased", "administrative"] as const;
export type CreditOrigin = (typeof CREDIT_ORIGINS)[number];

/** How one use of a service would be paid for, as credit_quote reports it. */
export type CreditFunding = "included" | "allowance" | "credits" | "insufficient" | "unavailable";

export type CreditQuote = {
  service: CreditService;
  label: string;
  enabled: boolean;
  plan: string;
  funding: CreditFunding;
  creditCost: number | null;
  balance: number;
  /** null: nothing included. -1: included without a number. */
  allowanceIncluded: number | null;
  allowanceUsed: number;
  periodResetsAt: string;
};

export function parseQuote(raw: unknown): CreditQuote | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.service !== "string" || !(CREDIT_SERVICES as readonly string[]).includes(r.service)) return null;
  return {
    service: r.service as CreditService,
    label: String(r.label ?? r.service),
    enabled: r.enabled === true,
    plan: String(r.plan ?? "free"),
    funding: (["included", "allowance", "credits", "insufficient", "unavailable"].includes(String(r.funding))
      ? r.funding : "unavailable") as CreditFunding,
    creditCost: typeof r.credit_cost === "number" ? r.credit_cost : null,
    balance: typeof r.balance === "number" ? r.balance : 0,
    allowanceIncluded: typeof r.allowance_included === "number" ? r.allowance_included : null,
    allowanceUsed: typeof r.allowance_used === "number" ? r.allowance_used : 0,
    periodResetsAt: String(r.period_resets_at ?? ""),
  };
}

/** What a statement costs in credits; the same rule as pricing_artifact_credit. */
export const statementPlanUnits = (statementType: string, accountCount: number): 1 | 2 =>
  statementType === "detailed" || accountCount !== 1 ? 2 : 1;

/** One sentence that tells the person what this use will cost before they confirm. */
export function describeQuote(q: CreditQuote): string {
  switch (q.funding) {
    case "included":
      return `Included in your plan. No credits are used.`;
    case "allowance": {
      const left = (q.allowanceIncluded ?? 0) - q.allowanceUsed;
      return `Uses ${q.creditCost ?? 1} of your ${left} plan credits left this month.`;
    }
    case "credits":
      return `Costs ${plural(q.creditCost ?? 0)}. You have ${plural(q.balance)}.`;
    case "insufficient":
      return `Needs ${plural(q.creditCost ?? 0)}. You have ${plural(q.balance)}.`;
    case "unavailable":
      return `Not available right now.`;
  }
}

export const plural = (n: number): string => `${n} credit${n === 1 ? "" : "s"}`;

/** What a refused or unpriced paid-only service says (the same words the server refuses with). */
export const CREDITS_NOT_AVAILABLE = "This isn't available yet.";

/** Whether a use can go ahead: a live quote that the plan, the allowance or the balance covers. */
export function isQuotePayable(q: CreditQuote | null): boolean {
  return q !== null && q.enabled && q.funding !== "insufficient" && q.funding !== "unavailable";
}

/** The line shown before confirming. No quote (credits off), a disabled service or no way to pay: not available yet. */
export function quoteDescription(q: CreditQuote | null): string {
  if (!q || !q.enabled || q.funding === "unavailable") return CREDITS_NOT_AVAILABLE;
  return describeQuote(q);
}

/**
 * The paid services the app may ask a quote for (GET /api/mobile/credits/quote). PDF statements are
 * quoted too, so the app can show their cost before Generate; unlike the other two they still run
 * free while credits are off, so a missing quote never blocks them.
 */
export const APP_QUOTE_SERVICES = ["pdf_statement", "specialized_report", "ai_assessment"] as const;
export type AppQuoteService = (typeof APP_QUOTE_SERVICES)[number];

export function parseAppQuoteService(v: unknown): AppQuoteService | null {
  return typeof v === "string" && (APP_QUOTE_SERVICES as readonly string[]).includes(v) ? (v as AppQuoteService) : null;
}

export const ORIGIN_LABEL: Record<CreditOrigin, string> = {
  promotional: "Earned rewards",
  referral: "Referral rewards",
  subscription: "From your plan",
  purchased: "Purchased",
  administrative: "From OneLedger",
};

export const ENTRY_LABEL: Record<string, string> = {
  grant: "Added",
  reserve: "Held for",
  commit: "Charged for",
  release: "Returned (not delivered)",
  reverse: "Refunded",
  expire: "Expired",
  adjust: "Adjusted by OneLedger",
};

/** Maps a database refusal to plain words. Unknown errors get a generic line, never internals. */
export function creditErrorMessage(message: string | undefined | null): string {
  const m = message ?? "";
  if (m.includes("insufficient_credits")) return "You don't have enough credits for this.";
  if (m.includes("service_unavailable")) return "This isn't available right now.";
  if (m.includes("not_authorized")) return "You don't have access to this Space.";
  if (m.includes("idempotency_key_reused")) return "That request was already used for something else. Please try again.";
  return "Something went wrong with credits. Nothing was charged.";
}

/** One group of a person's unspent credits that expire together (rewards; purchased never expire). */
export type ExpiringCredits = { origin: string; credits: number; expiresAt: string };

/** Adds up unspent lots of the same origin that expire at the same moment, keeping their order. */
export function groupExpiring(rows: { origin: string; remaining: number; expires_at: string | null }[]): ExpiringCredits[] {
  const out: ExpiringCredits[] = [];
  for (const r of rows) {
    if (r.origin === "purchased" || !(r.remaining > 0) || !r.expires_at) continue;
    const same = out.find((o) => o.origin === r.origin && o.expiresAt === r.expires_at);
    if (same) same.credits += r.remaining;
    else out.push({ origin: r.origin, credits: r.remaining, expiresAt: r.expires_at });
  }
  return out;
}

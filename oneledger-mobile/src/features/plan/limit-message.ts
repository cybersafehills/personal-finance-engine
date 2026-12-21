// The app's wording for the shared "your plan is full" error (web/shared/plan-limits.ts).
// The plan overview is available independently of the purchase provider.
import { getLocale, getMessages } from "@/i18n";
import { parsePlanLimitError, planLimitMessage, type PlanLimitError } from "../../../../web/shared/plan-limits";

export type PlanLimitOutcome = { kind: "plan_limit"; error: PlanLimitError };

export function planLimitText(error: PlanLimitError): string {
  if (getLocale() === "en") return planLimitMessage(error, { plansVisible: true });
  const w = getMessages().paid.limit;
  const noun = w.nouns[error.kind];
  const head = error.limit === null ? w.reached(noun.many) : error.limit === 0 ? w.upgrade(noun.many) : w.upTo(error.limit, error.limit === 1 ? noun.one : noun.many);
  return `${head} ${error.kind === "members" ? w.membersStay : w.restStays} ${w.compare}`;
}

/** A plan-limit outcome when `error` is the database's refusal, otherwise null. Never retried: the refusal is final until the plan or the count changes. */
export function planLimitOutcome(error: { message?: unknown; hint?: unknown } | null | undefined): PlanLimitOutcome | null {
  const parsed = parsePlanLimitError(error);
  return parsed ? { kind: "plan_limit", error: parsed } : null;
}

export const isPlanLimitOutcome = (value: unknown): value is PlanLimitOutcome =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "plan_limit";

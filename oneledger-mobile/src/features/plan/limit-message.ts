// The app's wording for the shared "your plan is full" error (web/shared/plan-limits.ts).
// The plan overview is available independently of the purchase provider.
import { getMessages } from "@/i18n/messages";
import { parsePlanLimitError, type PlanLimitError } from "../../../../web/shared/plan-limits";

export type PlanLimitOutcome = { kind: "plan_limit"; error: PlanLimitError };

export const planLimitText = (error: PlanLimitError): string => getMessages().growth.plan.limit(error);

/** A plan-limit outcome when `error` is the database's refusal, otherwise null. Never retried: the refusal is final until the plan or the count changes. */
export function planLimitOutcome(error: { message?: unknown; hint?: unknown } | null | undefined): PlanLimitOutcome | null {
  const parsed = parsePlanLimitError(error);
  return parsed ? { kind: "plan_limit", error: parsed } : null;
}

export const isPlanLimitOutcome = (value: unknown): value is PlanLimitOutcome =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "plan_limit";

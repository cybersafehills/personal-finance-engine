// The app's wording for the shared "your plan is full" error (web/shared/plan-limits.ts).
// The pointer to the plans page is added only while plans are visible, which is exactly while
// billingAvailable() is true; until a billing provider is connected the message stands alone.
import { parsePlanLimitError, planLimitMessage, type PlanLimitError } from "../../../../web/shared/plan-limits";
import { plansVisible } from "./visibility";

export type PlanLimitOutcome = { kind: "plan_limit"; error: PlanLimitError };

export const planLimitText = (error: PlanLimitError): string => planLimitMessage(error, { plansVisible: plansVisible() });

/** A plan-limit outcome when `error` is the database's refusal, otherwise null. Never retried: the refusal is final until the plan or the count changes. */
export function planLimitOutcome(error: { message?: unknown; hint?: unknown } | null | undefined): PlanLimitOutcome | null {
  const parsed = parsePlanLimitError(error);
  return parsed ? { kind: "plan_limit", error: parsed } : null;
}

export const isPlanLimitOutcome = (value: unknown): value is PlanLimitOutcome =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "plan_limit";

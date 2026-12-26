// The app's wording for the shared "your plan is full" error (web/shared/plan-limits.ts).
// The "See plans" button beside the message is the way to the plans (ActionProblem.tsx), so the
// sentence never names the page.
import { getLocale, getMessages } from "@/i18n";
import { parsePlanLimitError, parsePlanLimitMessage, planLimitMessage, type PlanLimitError } from "../../../../web/shared/plan-limits";

export type PlanLimitOutcome = { kind: "plan_limit"; error: PlanLimitError };

export function planLimitText(error: PlanLimitError): string {
  if (getLocale() === "en") return planLimitMessage(error, { plansVisible: false });
  const w = getMessages().paid.limit;
  const noun = w.nouns[error.kind];
  const head = error.limit === null ? w.reached(noun.many) : error.limit === 0 ? w.upgrade(noun.many) : w.upTo(error.limit, error.limit === 1 ? noun.one : noun.many);
  return `${head} ${error.kind === "members" ? w.membersStay : w.restStays}`;
}

/** A plan-limit outcome when `error` is the database's refusal, otherwise null. Never retried: the refusal is final until the plan or the count changes. */
export function planLimitOutcome(error: { message?: unknown; hint?: unknown } | null | undefined): PlanLimitOutcome | null {
  const parsed = parsePlanLimitError(error);
  return parsed ? { kind: "plan_limit", error: parsed } : null;
}

export const isPlanLimitOutcome = (value: unknown): value is PlanLimitOutcome =>
  typeof value === "object" && value !== null && (value as { kind?: unknown }).kind === "plan_limit";

// Refusals the server sends as a finished sentence, with no code beside it.
const SERVER_PLAN_REFUSALS = [
  /^Your plan includes up to \d+ /,
  /^You have reached the limit your plan includes /,
  /^Upgrade (your plan )?to /,
  /^Your plan.s report email recipient limit is reached/,
  /^AI Insights are included with /,
  /^You don.t have enough credits /,
];

/** Whether the server's own sentence says the Space's plan, or its credits, is the reason. */
export const isPlanRefusal = (message: unknown): boolean => typeof message === "string" && SERVER_PLAN_REFUSALS.some((r) => r.test(message));

/** The server's "plan is full" sentence in the person's language; anything else is returned as it came. */
export function planRefusalText(message: string): string {
  const limit = parsePlanLimitMessage(message);
  return limit ? planLimitText(limit) : message;
}

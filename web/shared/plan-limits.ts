// The one typed "your plan is full" error, shared by the web and the mobile app so both say the
// same thing. Pure and framework-free (web/shared is also watched by Metro).
//
// The database raises SQLSTATE 23514 with message `plan_limit_reached:<kind>` and a hint of the
// form `limit=<n>;plan=<stored tier>` (20270307000000). Older rows of the same error carry no
// hint, so the limit is optional here and the message degrades to a generic wording.
//
// Only CREATING one more is ever refused. Existing records are never deleted, hidden or locked,
// and reading, export, account deletion and security are never behind a plan (plans.ts).

export type PlanLimitKind = "wallets" | "budgets" | "goals" | "members" | "sources" | "rules" | "schedules" | "templates" | "email_recipients";

export const PLAN_LIMIT_CODE = "plan_limit_reached" as const;

export type PlanLimitError = {
  code: typeof PLAN_LIMIT_CODE;
  kind: PlanLimitKind;
  /** The allowance, when the database said what it is. */
  limit: number | null;
  /** The stored tier the allowance came from, when known. */
  plan: string | null;
};

type ErrorLike = { message?: unknown; details?: unknown; hint?: unknown; code?: unknown } | null | undefined;

const KINDS: readonly string[] = ["wallets", "budgets", "goals", "members", "sources", "rules", "schedules", "templates", "email_recipients"];

/** Reads a Supabase/PostgREST error (or any Error) and returns the typed limit error, or null. */
export function parsePlanLimitError(error: ErrorLike | Error): PlanLimitError | null {
  if (!error || typeof error !== "object") return null;
  const e = error as { message?: unknown; hint?: unknown };
  const message = typeof e.message === "string" ? e.message : "";
  const m = /plan_limit_reached:([a-z_]+)/.exec(message);
  if (!m || !KINDS.includes(m[1])) return null;
  const hint = typeof e.hint === "string" ? e.hint : "";
  const limitMatch = /limit=(\d+)/.exec(hint);
  const planMatch = /plan=([a-z_]+)/.exec(hint);
  return {
    code: PLAN_LIMIT_CODE,
    kind: m[1] as PlanLimitKind,
    limit: limitMatch ? Number(limitMatch[1]) : null,
    plan: planMatch ? planMatch[1] : null,
  };
}

const NOUN: Record<PlanLimitKind, { one: string; many: string }> = {
  wallets: { one: "wallet", many: "wallets" },
  budgets: { one: "active budget", many: "active budgets" },
  goals: { one: "active savings goal", many: "active savings goals" },
  members: { one: "person, including the owner", many: "people, including the owner" },
  sources: { one: "connected source", many: "connected sources" },
  rules: { one: "custom rule", many: "custom rules" },
  schedules: { one: "statement schedule", many: "statement schedules" },
  templates: { one: "import template", many: "import templates" },
  email_recipients: { one: "report email recipient", many: "report email recipients" },
};

export type PlanLimitWording = {
  /**
   * Add the pointer to the plans page. Pass true only where plans are visible: the mobile app
   * hides them until billingAvailable() is true, so it passes plansVisible(); the web passes true.
   */
  plansVisible: boolean;
};

/** "Your plan includes up to 2 wallets." plus what stays safe, plus the plans pointer if allowed. */
export function planLimitMessage(error: PlanLimitError, wording: PlanLimitWording): string {
  const noun = NOUN[error.kind];
  const head = error.limit === null
    ? `You have reached the limit your plan includes for ${noun.many}.`
    : error.limit === 0 ? `Upgrade your plan to create ${noun.many}.` : `Your plan includes up to ${error.limit} ${error.limit === 1 ? noun.one : noun.many}.`;
  const tail = error.kind === "members"
    ? "Existing members and pending invites stay as they are."
    : "Everything you already have stays available.";
  const link = wording.plansVisible ? " See Plan & billing to compare plans." : "";
  return `${head} ${tail}${link}`;
}

/** Convenience: the message when `error` is a plan-limit error, otherwise null. */
export function planLimitMessageFor(error: ErrorLike | Error, wording: PlanLimitWording): string | null {
  const parsed = parsePlanLimitError(error);
  return parsed ? planLimitMessage(parsed, wording) : null;
}

/** Reads back a sentence planLimitMessage wrote, so the app can say it in the person's language. */
export function parsePlanLimitMessage(text: string): PlanLimitError | null {
  const said = /up to (\d+) /.exec(text);
  const limits = said ? [Number(said[1])] : [0, null];
  for (const kind of KINDS as readonly PlanLimitKind[]) for (const limit of limits) {
    const error: PlanLimitError = { code: PLAN_LIMIT_CODE, kind, limit, plan: null };
    if ([true, false].some((plansVisible) => planLimitMessage(error, { plansVisible }) === text)) return error;
  }
  return null;
}

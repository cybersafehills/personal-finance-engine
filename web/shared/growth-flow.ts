// The first-run flow as typed data: stable step ids, a version, answer vocabularies and
// conditional visibility. Screens render from this; nothing here runs remote code.
//
// Answers are ids, never free text. The existing own-user personalization profile stores
// these answers; intent maps onto the three values legacy setup already accepts.
// An answer or remotely approved optional-question order never grants access or a plan.

export const FLOW_VERSION = 1;

/** The six things someone can say brought them here. The database knows three (see dbIntent). */
export const INTENT_OPTIONS = [
  { id: "personal_finances", label: "Manage my personal finances" },
  { id: "understand_spending", label: "Understand my spending" },
  { id: "household", label: "Manage household finances" },
  { id: "business", label: "Organise business finances" },
  { id: "multiple_wallets", label: "Manage several wallets" },
  { id: "build_habits", label: "Build better money habits" },
] as const;

export const CHALLENGE_OPTIONS = [
  { id: "where_money_goes", label: "Knowing where money goes" },
  { id: "momo_tracking", label: "Keeping track of mobile money transactions" },
  { id: "multiple_accounts", label: "Managing several accounts" },
  { id: "stay_in_budget", label: "Staying within a budget" },
  { id: "save_consistently", label: "Saving consistently" },
  { id: "recurring_expenses", label: "Remembering recurring expenses" },
  { id: "separate_business", label: "Separating personal and business money", intents: ["business", "multiple_wallets", "personal_finances"] },
  { id: "shared_finances", label: "Managing shared finances", intents: ["household"] },
] as const;

export const GOAL_OPTIONS = [
  { id: "spend_intentionally", label: "Spend more intentionally" },
  { id: "save_more", label: "Save more consistently" },
  { id: "understand_patterns", label: "Understand my financial patterns" },
  { id: "organise_accounts", label: "Organise my accounts" },
  { id: "household_expenses", label: "Manage household expenses", intents: ["household"] },
  { id: "prepare_future", label: "Prepare for future expenses" },
  { id: "business_organisation", label: "Improve business organisation", intents: ["business"] },
] as const;

export const HABIT_OPTIONS = [
  { id: "momo_messages", label: "Mobile money messages" },
  { id: "bank_app", label: "Banking apps" },
  { id: "notes_spreadsheet", label: "Notes or spreadsheets" },
  { id: "other_app", label: "Another finance app" },
  { id: "manual_records", label: "Manual records" },
  { id: "no_tracking", label: "I don't track it consistently" },
] as const;

/** Categories only: no credentials, numbers or balances are ever asked for. */
export const PROVIDER_OPTIONS = [
  { id: "mtn_momo", label: "MTN MoMo" },
  { id: "airtel_money", label: "Airtel Money" },
  { id: "bank", label: "Bank account" },
  { id: "cash", label: "Cash" },
  { id: "other", label: "Something else" },
] as const;

type Option = { readonly id: string; readonly label: string; readonly intents?: readonly string[] };
const ids = (options: readonly Option[]) => options.map((o) => o.id);

export type IntentId = (typeof INTENT_OPTIONS)[number]["id"];
export type DbIntent = "personal" | "household" | "business";

/** The three intents the database accepts. Not a plan, and not a permission. */
export function dbIntent(intent: IntentId): DbIntent {
  return intent === "household" ? "household" : intent === "business" ? "business" : "personal";
}

export type Answers = {
  intent?: IntentId;
  challenges?: string[];
  goals?: string[];
  habits?: string[];
  providers?: string[];
};
export type AnswerKey = keyof Answers;

export type StepId =
  | "welcome" | "value" | "intent" | "challenges" | "goals" | "habits" | "providers"
  | "preferences" | "account" | "verify" | "preview" | "summary";

type Kind = "info" | "single" | "multi" | "preferences" | "auth";
export type StepDef = {
  id: StepId;
  kind: Kind;
  title: string;
  /** Which answer this step collects. */
  answer?: AnswerKey;
  options?: readonly Option[];
  required?: boolean;
  /** For a multi-select question: the most answers one person can pick. */
  maxChoices?: number;
  /** Plain data, not code: the step is shown only when every condition holds. */
  showIf?: { signedOut?: boolean; signedIn?: boolean; intentIn?: readonly IntentId[] };
  event: string;
};

/**
 * Challenges, goals and habits each take at most three answers, so what someone picks says
 * what matters most to them. Which providers they use stays open. The database refuses more
 * (validate_growth_answers); answers saved before the limit are left as they are.
 */
export const MAX_CHOICES = 3;

// The canonical twelve. Two deliberate differences from the written order, so nothing is
// duplicated and the value comes first: the personalised preview and summary (which need
// only the answers) come before the account is created, and the language/currency/time-zone
// step is the existing setup screen, shown after verification. Account and verification
// reuse the native sign-up and verify-email screens. The welcome and value stages are the
// existing welcome pages, so this flow opens at "intent".
export const STEPS: readonly StepDef[] = [
  { id: "welcome", kind: "info", title: "Meet your financial companion.", event: "welcome" },
  { id: "value", kind: "info", title: "What OneLedger helps you do", event: "value" },
  { id: "intent", kind: "single", title: "What brings you to OneLedger?", answer: "intent", options: INTENT_OPTIONS, required: true, event: "intent" },
  { id: "challenges", kind: "multi", title: "What is hardest to manage about your money?", answer: "challenges", options: CHALLENGE_OPTIONS, maxChoices: MAX_CHOICES, event: "challenges" },
  { id: "goals", kind: "multi", title: "What would you like to achieve?", answer: "goals", options: GOAL_OPTIONS, maxChoices: MAX_CHOICES, event: "goals" },
  { id: "habits", kind: "multi", title: "How do you manage your money today?", answer: "habits", options: HABIT_OPTIONS, maxChoices: MAX_CHOICES, event: "habits" },
  { id: "providers", kind: "multi", title: "Which accounts do you use?", answer: "providers", options: PROVIDER_OPTIONS, event: "providers" },
  { id: "preview", kind: "info", title: "Your OneLedger, at a glance", event: "preview" },
  { id: "summary", kind: "info", title: "Your setup summary", event: "summary" },
  { id: "account", kind: "auth", title: "Create your account", showIf: { signedOut: true }, event: "account" },
  { id: "verify", kind: "auth", title: "Confirm your email", showIf: { signedOut: true }, event: "verify" },
  { id: "preferences", kind: "preferences", title: "Your language, currency and time zone", showIf: { signedIn: true }, event: "preferences" },
];

/**
 * `introSkipped`: the person chose "Skip to sign-up" before the account, so the questions
 * (intent included) are no longer owed. Answers given before skipping are kept.
 */
export type Context = { signedIn: boolean; introSkipped?: boolean };

/** Options relevant to this person's intent. An option with no `intents` is always offered. */
export function optionsFor(step: StepDef, intent: IntentId | undefined): readonly Option[] {
  return (step.options ?? []).filter((o) => !o.intents || !intent || o.intents.includes(intent));
}

export function stepVisible(step: StepDef, answers: Answers, ctx: Context): boolean {
  const cond = step.showIf;
  if (!cond) return true;
  if (cond.signedOut && ctx.signedIn) return false;
  if (cond.signedIn && !ctx.signedIn) return false;
  if (cond.intentIn && (!answers.intent || !cond.intentIn.includes(answers.intent))) return false;
  return true;
}

export const OPTIONAL_QUESTION_ORDER = ["challenges", "goals", "habits", "providers"] as const;
export type OptionalQuestion = (typeof OPTIONAL_QUESTION_ORDER)[number];
export function questionOrder(raw: unknown): OptionalQuestion[] {
  return Array.isArray(raw) && raw.length === 4 && new Set(raw).size === 4 && raw.every(id => (OPTIONAL_QUESTION_ORDER as readonly unknown[]).includes(id))
    ? raw as OptionalQuestion[] : [...OPTIONAL_QUESTION_ORDER];
}
export function orderedSteps(order?: readonly OptionalQuestion[]): StepDef[] {
  const optional = questionOrder(order).map(id => STEPS.find(s => s.id === id)!);
  return [...STEPS.slice(0,3), ...optional, ...STEPS.slice(7)];
}
export const visibleSteps = (answers: Answers, ctx: Context, order?: readonly OptionalQuestion[]): StepDef[] => orderedSteps(order).filter((s) => stepVisible(s, answers, ctx));

export function nextStep(from: StepId, answers: Answers, ctx: Context, order?: readonly OptionalQuestion[]): StepId | null {
  const steps = orderedSteps(order);
  const list = visibleSteps(answers, ctx, order);
  const at = steps.findIndex((s) => s.id === from);
  return list.find((s) => steps.findIndex((x) => x.id === s.id) > at)?.id ?? null;
}

export function previousStep(from: StepId, answers: Answers, ctx: Context, order?: readonly OptionalQuestion[]): StepId | null {
  const steps = orderedSteps(order);
  const list = visibleSteps(answers, ctx, order);
  const at = steps.findIndex((s) => s.id === from);
  return [...list].reverse().find((s) => steps.findIndex((x) => x.id === s.id) < at)?.id ?? null;
}

/** True when a multi-select step already holds as many answers as it allows. */
export function atChoiceLimit(step: StepDef, selected: readonly string[]): boolean {
  return step.maxChoices !== undefined && selected.length >= step.maxChoices;
}

/**
 * The answers after tapping one option: a single choice replaces, a multiple choice turns on
 * or off. A new choice past the step's limit is ignored; removing one always works.
 */
export function toggleChoice(step: StepDef, selected: readonly string[], id: string): string[] {
  if (step.kind === "single") return [id];
  if (selected.includes(id)) return selected.filter((v) => v !== id);
  return atChoiceLimit(step, selected) ? [...selected] : [...selected, id];
}

/** Required answers still missing before this step can be left. */
export function canLeave(step: StepDef, answers: Answers): boolean {
  if (!step.required || !step.answer) return true;
  const value = answers[step.answer];
  return Array.isArray(value) ? value.length > 0 : !!value;
}

/**
 * Where to resume. The last step the person reached, if it still exists and is visible;
 * otherwise the first visible step whose required answer is missing; otherwise the first
 * visible step. A removed or reordered step id therefore never corrupts progress. After
 * "Skip to sign-up" a missing question answer (intent) no longer holds anyone back.
 */
export function resumeStep(saved: string | undefined, answers: Answers, ctx: Context): StepId {
  const list = visibleSteps(answers, ctx);
  const first = list[0]?.id ?? "welcome";
  const known = list.find((s) => s.id === saved);
  const blocker = list.find((s) => !canLeave(s, answers) && !(ctx.introSkipped && s.answer));
  if (known) {
    // Never resume past a missing required answer.
    const knownAt = list.indexOf(known);
    return blocker && list.indexOf(blocker) < knownAt ? blocker.id : known.id;
  }
  return blocker?.id ?? first;
}

/** Keeps only vocabulary this build knows, so an old or tampered draft cannot inject values. */
export function sanitizeAnswers(input: unknown): Answers {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Answers = {};
  if (typeof raw.intent === "string" && ids(INTENT_OPTIONS).includes(raw.intent)) out.intent = raw.intent as IntentId;
  const many = (key: "challenges" | "goals" | "habits" | "providers", options: readonly Option[], max?: number) => {
    const value = raw[key];
    if (!Array.isArray(value)) return;
    const allowed = ids(options);
    // Over the limit (an older draft or a saved profile from before it): the first ones stay.
    const kept = [...new Set(value.filter((v): v is string => typeof v === "string" && allowed.includes(v)))].slice(0, max);
    if (kept.length) out[key] = kept;
  };
  many("challenges", CHALLENGE_OPTIONS, MAX_CHOICES);
  many("goals", GOAL_OPTIONS, MAX_CHOICES);
  many("habits", HABIT_OPTIONS, MAX_CHOICES);
  many("providers", PROVIDER_OPTIONS);
  return out;
}

/** Drops multi-select answers that a changed intent no longer offers. */
export function reconcileAnswers(answers: Answers): Answers {
  const intent = answers.intent;
  const out: Answers = { ...answers };
  const prune = (key: "challenges" | "goals", options: readonly Option[]) => {
    if (!out[key]) return;
    const allowed = new Set(optionsFor({ options } as StepDef, intent).map((o) => o.id));
    const kept = out[key]!.filter((v) => allowed.has(v));
    if (kept.length) out[key] = kept; else delete out[key];
  };
  prune("challenges", CHALLENGE_OPTIONS);
  prune("goals", GOAL_OPTIONS);
  return out;
}

// Words for the onboarding answers in the console (pure, unit-tested). The ids and labels are
// copied from web/shared/growth-flow.ts, which onboarding-answers.test.ts checks; the console
// does not import app code.

export type AnswerQuestion = "intent" | "challenges" | "goals" | "habits" | "providers";

export const QUESTION_LABEL: Record<AnswerQuestion, string> = {
  intent: "What brings you to OneLedger?",
  challenges: "What is hardest to manage about your money?",
  goals: "What would you like to achieve?",
  habits: "How do you manage your money today?",
  providers: "Which accounts do you use?",
};

export const QUESTION_NOTE: Record<AnswerQuestion, string> = {
  intent: "One answer each.",
  challenges: "Up to 3 answers each.",
  goals: "Up to 3 answers each.",
  habits: "Up to 3 answers each.",
  providers: "Any number of answers each.",
};

export const OPTION_LABEL: Record<AnswerQuestion, Record<string, string>> = {
  intent: {
    personal_finances: "Manage my personal finances",
    understand_spending: "Understand my spending",
    household: "Manage household finances",
    business: "Organise business finances",
    multiple_wallets: "Manage several wallets",
    build_habits: "Build better money habits",
  },
  challenges: {
    where_money_goes: "Knowing where money goes",
    momo_tracking: "Keeping track of mobile money transactions",
    multiple_accounts: "Managing several accounts",
    stay_in_budget: "Staying within a budget",
    save_consistently: "Saving consistently",
    recurring_expenses: "Remembering recurring expenses",
    separate_business: "Separating personal and business money",
    shared_finances: "Managing shared finances",
  },
  goals: {
    spend_intentionally: "Spend more intentionally",
    save_more: "Save more consistently",
    understand_patterns: "Understand my financial patterns",
    organise_accounts: "Organise my accounts",
    household_expenses: "Manage household expenses",
    prepare_future: "Prepare for future expenses",
    business_organisation: "Improve business organisation",
  },
  habits: {
    momo_messages: "Mobile money messages",
    bank_app: "Banking apps",
    notes_spreadsheet: "Notes or spreadsheets",
    other_app: "Another finance app",
    manual_records: "Manual records",
    no_tracking: "I don't track it consistently",
  },
  providers: {
    mtn_momo: "MTN MoMo",
    airtel_money: "Airtel Money",
    bank: "Bank account",
    cash: "Cash",
    other: "Something else",
  },
};

export type AnswerInsights = {
  window_days: number;
  minimum_count: number;
  respondents: number | null;
  questions: { question: AnswerQuestion; options: { id: string; people: number | null; share: number | null }[] }[];
};

export const optionLabel = (question: AnswerQuestion, id: string): string => OPTION_LABEL[question]?.[id] ?? id;

/** "Fewer than 3" for a hidden count, otherwise the number. */
export const peopleText = (people: number | null, minimum: number): string => (people === null ? `Fewer than ${minimum}` : String(people));

/** A share of respondents as a whole percentage, or a dash when the count is hidden. */
export const shareText = (share: number | null): string => (share === null ? "–" : `${Math.round(share * 100)}%`);

/** The screens that offer "Skip to sign-up", in walking order (the questions do not). */
export type SkipScreen = "welcome" | "value";

export const SKIP_SCREEN_LABEL: Record<SkipScreen, string> = {
  welcome: "The welcome screen",
  value: "The example (a message becomes a record)",
};

export type SkipFunnel = {
  window_days: number;
  minimum_count: number;
  /** People who answered every question and reached the account; null when hidden. */
  completed: number | null;
  skips: { screen: SkipScreen; people: number | null }[];
};

export const skipScreenLabel = (screen: string): string => SKIP_SCREEN_LABEL[screen as SkipScreen] ?? screen;

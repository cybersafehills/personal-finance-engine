// Logical notification destinations -> web paths. A template stores a
// destination KEY, never a URL (the database rejects anything else), so this
// allowlist is the only place a notification can send someone. Unknown or
// unavailable destinations resolve to null: the card is then not a link and
// the user stays in the inbox, which is the safe fallback.
//
// Mirrors supabase/migrations/20270207000000 (notification_template_problems).

export type NotificationDestination =
  | "overview"
  | "notifications"
  | "transactions"
  | "pay"
  | "budgets"
  | "goals"
  | "insights"
  | "reports"
  | "subscription"
  | "security"
  | "notification_prefs";

const WEB_PATHS: Readonly<Record<string, string>> = {
  overview: "/",
  notifications: "/notifications",
  transactions: "/transactions",
  pay: "/pay",
  budgets: "/budgets",
  goals: "/budgets/goals",
  insights: "/insights",
  reports: "/reports",
  security: "/settings/security",
  notification_prefs: "/settings/notifications",
  // The Billing & Plan page shows plans and the trial state. It does not collect
  // payment today; trial and subscription notices only point people to it.
  subscription: "/plan",
};

export function webPathForDestination(destination: unknown): string | null {
  if (typeof destination !== "string") return null;
  return Object.hasOwn(WEB_PATHS, destination) ? WEB_PATHS[destination] : null;
}

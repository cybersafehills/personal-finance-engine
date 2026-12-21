import "server-only";

// Recurring payments (20270320000000_recurring_payments.sql). OPT-IN, like
// Bills: OFF unless RECURRING_PAYMENTS_ENABLED is exactly "true". The optional
// allowlist stages a beta to named Spaces. Checked on the server by every web
// action and page, and sent to the phone in GET /api/mobile/config.
//
//   RECURRING_PAYMENTS_ENABLED             - master switch
//   RECURRING_PAYMENTS_WORKSPACE_ALLOWLIST - comma-separated workspace ids; empty = everyone

export function isRecurringPaymentsEnabled(workspaceId: string | null): boolean {
  if (process.env.RECURRING_PAYMENTS_ENABLED !== "true") return false;
  const raw = process.env.RECURRING_PAYMENTS_WORKSPACE_ALLOWLIST?.trim();
  if (!raw) return true;
  if (!workspaceId) return false;
  const allow = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return allow.length === 0 || allow.includes(workspaceId);
}

/**
 * Which Spaces a server-wide job (the daily reminders) may touch: false when the
 * feature is off, null for every Space, or the allowlisted ids. Same rule as
 * isRecurringPaymentsEnabled, so a Space is reminded exactly when it sees the page.
 */
export function recurringPaymentsScope(): false | null | string[] {
  if (process.env.RECURRING_PAYMENTS_ENABLED !== "true") return false;
  const allow = (process.env.RECURRING_PAYMENTS_WORKSPACE_ALLOWLIST ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return allow.length === 0 ? null : allow;
}

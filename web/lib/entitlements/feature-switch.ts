// The switch for plan-gated FEATURES (forecasting, trend insights, custom analysis periods...).
//
// Deliberately NOT ENTITLEMENTS_ENABLED. That flag is already "true" in production while nothing
// but the billing page's display reads it; wiring feature checks to it would restrict every
// Free workspace the moment this code deploys. This is a separate switch, off unless the
// variable is exactly "true", with the same optional workspace allowlist for a staged rollout.
//
//   FEATURE_GATING_ENABLED    - off (unset) => every feature check returns true: today's behaviour.
//   FEATURE_GATING_ALLOWLIST  - optional comma-separated workspace ids for a staged rollout.
//
// Count limits (wallets, budgets, goals, members) are a separate, database-side control
// (plan_enforcement_controls). This switch never gates a user's own ledger, export, account
// deletion or security (plans.ts guardrail).

export function isFeatureGatingEnabled(
  workspaceId: string | null,
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): boolean {
  if (env.FEATURE_GATING_ENABLED !== "true") return false;
  const raw = env.FEATURE_GATING_ALLOWLIST?.trim();
  if (!raw) return true;
  if (!workspaceId) return false;
  return raw.split(",").map((s) => s.trim()).filter(Boolean).includes(workspaceId);
}

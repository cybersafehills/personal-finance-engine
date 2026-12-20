import "server-only";

// App Experience rollout switch (docs/app-experiences/07_QA_AND_RELEASE_PLAN.md).
// Dark by default: only APP_EXPERIENCE_ENABLED=true turns it on, optionally
// limited to APP_EXPERIENCE_WORKSPACE_ALLOWLIST (comma-separated ids). Off means
// everyone opens on Classic and no setting or prompt is shown; saved choices
// are kept and apply again when it is turned back on. A presentation switch,
// never an authorization boundary.

export function isAppExperienceEnabled(workspaceId: string | null): boolean {
  if (process.env.APP_EXPERIENCE_ENABLED !== "true") return false;
  const raw = process.env.APP_EXPERIENCE_WORKSPACE_ALLOWLIST?.trim();
  if (!raw) return true;
  const allow = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return allow.length === 0 || (workspaceId !== null && allow.includes(workspaceId));
}

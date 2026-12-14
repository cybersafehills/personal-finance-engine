// What a queued or scheduled statement may read. The statement-jobs worker runs
// with the service role, so row level security does not protect its queries:
// this is the access boundary, decided again when the job runs (not only when
// it was queued), and it refuses whenever it cannot establish an answer.

export type StatementJobAccess =
  | { ok: true; sourceIds: string[]; restrictToSources: boolean }
  | { ok: false; reason: "no_access" | "account_unavailable" };

export function resolveStatementJobAccess(input: {
  workspaceKind: string | null;
  isActiveMember: boolean;
  /** Household only: the creator's visible sources; null if the lookup failed. */
  visibleSourceIds: string[] | null;
  requestedSourceIds: string[];
}): StatementJobAccess {
  const { workspaceKind, isActiveMember, visibleSourceIds } = input;
  const requested = input.requestedSourceIds;
  if (!workspaceKind || !isActiveMember) {
    return { ok: false, reason: "no_access" };
  }
  if (workspaceKind !== "household") {
    return {
      ok: true,
      sourceIds: requested,
      restrictToSources: requested.length > 0,
    };
  }
  if (!visibleSourceIds) return { ok: false, reason: "no_access" };
  const visible = new Set(visibleSourceIds);
  if (!requested.every((id) => visible.has(id))) {
    return { ok: false, reason: "account_unavailable" };
  }
  // "All accounts" in a household means all the creator's, never every row.
  const sourceIds = requested.length > 0 ? requested : [...visible];
  if (sourceIds.length === 0) {
    return { ok: false, reason: "account_unavailable" };
  }
  return { ok: true, sourceIds, restrictToSources: true };
}

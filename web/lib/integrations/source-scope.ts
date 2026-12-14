// Which financial sources a service-role read may include for one person.
//
// Exports, accountant packages and connector syncs run with the service role,
// so row level security does not protect their queries. In a household Space a
// member sees only the sources they own or that are shared into it, and these
// files must follow the same rule. It refuses whenever it cannot tell.

// Structural typing keeps this file free of package imports, so `deno test` can
// load it.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** null: personal or organisation Space, where a member sees everything. */
export type SourceScope = { sourceIds: string[] } | null;

export async function resolveSourceScope(
  admin: any,
  workspaceId: string,
  userId: string | null | undefined,
): Promise<SourceScope> {
  const { data: workspace, error } = await admin
    .from("workspaces")
    .select("kind")
    .eq("id", workspaceId)
    .maybeSingle();
  if (error || !workspace) throw new Error("The Space could not be checked.");
  if (workspace.kind !== "household") return null;

  if (!userId) throw new Error("A household file needs a member to own it.");
  const membership = await admin
    .from("workspace_memberships")
    .select("user_id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (membership.error || !membership.data) {
    throw new Error("The person who asked for this is no longer a member.");
  }
  const visible = await admin.rpc("visible_source_ids_for_user", {
    p_workspace_id: workspaceId,
    p_user_id: userId,
  });
  if (visible.error) throw new Error("Shared accounts could not be checked.");
  return { sourceIds: (visible.data ?? []) as string[] };
}

/**
 * The accounts a background job may read for a saved request, where an empty
 * request means "all". `restrict` false means no account filter at all, which is
 * never the answer in a household.
 */
export function narrowToScope(
  requested: string[],
  scope: SourceScope,
): { sourceIds: string[]; restrict: boolean } {
  if (!scope) return { sourceIds: requested, restrict: requested.length > 0 };
  const sourceIds = requested.length > 0
    ? requested.filter((id) => scope.sourceIds.includes(id))
    : scope.sourceIds;
  return { sourceIds, restrict: true };
}

/** Applies a scope to a query over a table with `financial_source_id`. */
export function withSourceScope<Q>(query: Q, scope: SourceScope): Q {
  return scope ? (query as any).in("financial_source_id", scope.sourceIds) : query;
}

/**
 * A household file holds what its creator could see, so only they may take it.
 * Other Spaces keep their existing permission check.
 */
export function mayDownloadSpaceFile(
  workspaceKind: string | null | undefined,
  createdBy: string | null | undefined,
  userId: string | null | undefined,
): boolean {
  if (!workspaceKind) return false;
  if (workspaceKind !== "household") return true;
  return !!userId && createdBy === userId;
}

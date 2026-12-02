// What one scheduled report may contain, for one recipient. The report jobs run
// with the service-role key, which bypasses row-level security, so this module
// is the access boundary. It fails closed: anything it cannot establish throws,
// and there is no value that means "unfiltered" by accident.
//
// Import-free (structural client type) so `deno test web/lib` covers it.

// The few PostgREST calls used here, typed structurally so any Supabase client fits.
// deno-lint-ignore no-explicit-any
type Client = { from(table: string): any; rpc(fn: string, args: Record<string, unknown>): any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The sources a restricted report was (or may be) built from. */
export type ReportSourceScope = {
  /** Sources whose transactions may be counted. */
  transactionSourceIds: string[];
  /** Sources whose provider balance may be shown: narrower than the above. */
  balanceSourceIds: string[];
};

export type ReportScope =
  /** Personal and organization Spaces: an active member sees the whole ledger. */
  | { kind: "unrestricted" }
  /** Household Spaces: only what this member owns or has had shared with them. */
  | ({ kind: "restricted" } & ReportSourceScope);

export type ReportAccess =
  | { status: "allowed"; scope: ReportScope }
  /** Known answer: the recipient is not an active member. Skip, don't retry as a failure. */
  | { status: "not_member" };

/** Access could not be established. The report must not be built or sent; a later tick retries. */
export class ReportAccessError extends Error {
  readonly code = "report_access_unknown";
  constructor(detail: string) {
    super(`report_access_unknown: ${detail}`);
    this.name = "ReportAccessError";
  }
}

type QueryResult = { data: unknown; error: { message: string } | null };

function rowsOrThrow(result: QueryResult, what: string): unknown[] {
  if (result.error) {
    throw new ReportAccessError(`${what}: ${result.error.message}`);
  }
  if (!Array.isArray(result.data)) {
    throw new ReportAccessError(`${what}: no result`);
  }
  return result.data;
}

function idOrThrow(value: unknown, what: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ReportAccessError(`${what}: unexpected row`);
  }
  return value;
}

async function householdScope(
  client: Client,
  workspaceId: string,
  userId: string,
): Promise<ReportScope> {
  const visible = rowsOrThrow(
    await client.rpc("visible_source_ids_for_user", {
      p_workspace_id: workspaceId,
      p_user_id: userId,
    }),
    "visible sources lookup",
  ).map((id) => idOrThrow(id, "visible sources lookup"));

  // A `share_transactions` link shares transactions but not the balance, so a
  // balance needs ownership or a `share_account` link.
  const owned = rowsOrThrow(
    await client.from("financial_sources").select("id").eq(
      "owner_user_id",
      userId,
    ),
    "owned sources lookup",
  ).map((row) => idOrThrow((row as { id?: unknown }).id, "owned sources lookup"));

  const sharedAccounts = rowsOrThrow(
    await client.from("source_space_links").select("financial_source_id")
      .eq("workspace_id", workspaceId)
      .eq("status", "active")
      .eq("visibility_mode", "share_account"),
    "shared accounts lookup",
  ).map((row) =>
    idOrThrow(
      (row as { financial_source_id?: unknown }).financial_source_id,
      "shared accounts lookup",
    )
  );

  const balanceAllowed = new Set([...owned, ...sharedAccounts]);
  const transactionSourceIds = [...new Set(visible)].sort();
  return {
    kind: "restricted",
    transactionSourceIds,
    balanceSourceIds: transactionSourceIds.filter((id) =>
      balanceAllowed.has(id)
    ),
  };
}

/** Throws ReportAccessError whenever the answer is not known. */
export async function resolveReportAccess(
  client: Client,
  workspaceId: string,
  userId: string,
): Promise<ReportAccess> {
  const workspace: QueryResult = await client.from("workspaces").select("kind")
    .eq("id", workspaceId).maybeSingle();
  if (workspace.error) {
    throw new ReportAccessError(`workspace lookup: ${workspace.error.message}`);
  }
  if (!workspace.data) {
    throw new ReportAccessError("workspace lookup: not found");
  }

  // Report preferences outlive a membership, so this is checked every time.
  const membership: QueryResult = await client.from("workspace_memberships")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (membership.error) {
    throw new ReportAccessError(
      `membership lookup: ${membership.error.message}`,
    );
  }
  if (!membership.data) return { status: "not_member" };

  const kind = (workspace.data as { kind?: unknown }).kind;
  if (kind === "personal" || kind === "organization") {
    return { status: "allowed", scope: { kind: "unrestricted" } };
  }
  if (kind === "household") {
    return {
      status: "allowed",
      scope: await householdScope(client, workspaceId, userId),
    };
  }
  throw new ReportAccessError("workspace lookup: unknown kind");
}

/**
 * The source ids a query must be limited to, or null for no limit. An EMPTY
 * list means "nothing": callers must return no rows without querying. Rows
 * with no source are excluded from a restricted scope, as row-level security
 * does (can_view_source_in_space is false for them in a household).
 */
export function sourceLimit(
  scope: ReportScope,
  purpose: "transactions" | "balance",
): string[] | null {
  if (scope.kind === "unrestricted") return null;
  return purpose === "balance"
    ? scope.balanceSourceIds
    : scope.transactionSourceIds;
}

/** What to store on a generated report so later reuse can be re-checked. */
export function sourceScopeRecord(
  scope: ReportScope,
): ReportSourceScope | undefined {
  if (scope.kind === "unrestricted") return undefined;
  return {
    transactionSourceIds: scope.transactionSourceIds,
    balanceSourceIds: scope.balanceSourceIds,
  };
}

function isSubset(stored: unknown, allowed: readonly string[]): boolean {
  if (!Array.isArray(stored)) return false;
  const set = new Set(allowed);
  return stored.every((id) => typeof id === "string" && set.has(id));
}

/**
 * Whether an already-generated report may still be sent to, or reused for, a
 * recipient with `scope`: everything it was built from must still be allowed.
 * A restricted recipient's report with no recorded scope is refused, because
 * nothing shows what went into it.
 */
export function payloadWithinScope(
  payload: { sourceScope?: ReportSourceScope } | null | undefined,
  scope: ReportScope,
): boolean {
  if (scope.kind === "unrestricted") return true;
  const stored = payload?.sourceScope;
  return !!stored &&
    isSubset(stored.transactionSourceIds, scope.transactionSourceIds) &&
    isSubset(stored.balanceSourceIds, scope.balanceSourceIds);
}

/**
 * Earlier reports (newest first) that may feed trends, streaks and the month
 * forecast: the unbroken run of ones still within scope.
 */
export function usablePriorPayloads<
  T extends { sourceScope?: ReportSourceScope },
>(newestFirst: readonly T[], scope: ReportScope): T[] {
  const firstBlocked = newestFirst.findIndex((p) =>
    !payloadWithinScope(p, scope)
  );
  return firstBlocked === -1
    ? [...newestFirst]
    : newestFirst.slice(0, firstBlocked);
}

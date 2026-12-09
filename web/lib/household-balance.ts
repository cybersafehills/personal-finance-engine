// A household transaction keeps its balance in transaction_balances, not on
// the row (20270204000000). Signed-in readers get it back under their own
// access rules; the service role bypasses those, so it asks explicitly.

// Only what is used here. This file is tested by Deno without installed
// packages, so it cannot import the Supabase types.
type Db = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from(table: string): any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc(name: string, args: Record<string, unknown>): any;
};

/**
 * The held balance of one transaction, or null. Pass the signed-in person's
 * client: its access rules are the only check. A failed lookup hides the
 * balance and nothing else.
 */
export async function heldBalanceFor(
  session: Db,
  transactionId: string,
): Promise<number | null> {
  const { data, error } = await session
    .from("transaction_balances")
    .select("balance_after_rwf")
    .eq("transaction_id", transactionId)
    .maybeSingle();
  if (error || !data) return null;
  return data.balance_after_rwf;
}

export type BalanceScope =
  | { kind: "unrestricted" }
  | { kind: "sources"; sourceIds: string[] }
  | { kind: "none" };

/**
 * Which balances a server-generated document for `userId` may include. In a
 * household that is the sources they own or hold a full share of. Anything it
 * cannot establish means no balance.
 */
export async function resolveBalanceScope(
  service: Db,
  workspaceId: string,
  userId: string,
): Promise<BalanceScope> {
  const { data: workspace, error } = await service
    .from("workspaces")
    .select("kind")
    .eq("id", workspaceId)
    .maybeSingle();
  if (error || !workspace) return { kind: "none" };
  if (workspace.kind !== "household") return { kind: "unrestricted" };

  const { data, error: sourcesError } = await service.rpc(
    "balance_visible_source_ids_for_user",
    { p_workspace_id: workspaceId, p_user_id: userId },
  );
  if (sourcesError) {
    console.error("resolveBalanceScope: balance source lookup failed:", sourcesError.message);
    return { kind: "none" };
  }
  const sourceIds = (data ?? []) as string[];
  return sourceIds.length > 0 ? { kind: "sources", sourceIds } : { kind: "none" };
}

/**
 * The canonical provider-reported balance as of `beforeUtc` (exclusive) -
 * the latest transaction's balance_after_rwf strictly before that instant, or
 * null when none exists yet (master prompt §31: never a second
 * running-balance algorithm computed here).
 *
 * In a household the figure comes from the view that adds held balances back,
 * limited to the sources whose balance this person may see. The service role
 * bypasses access rules, so that limit is the only thing enforcing them. It is
 * narrower than the report's source-visibility filter, which applies to
 * households only.
 */
export async function fetchBalanceBefore(
  service: Db,
  workspaceId: string,
  beforeUtc: Date,
  scope: BalanceScope,
): Promise<number | null> {
  if (scope.kind === "none") return null;
  let query = service
    .from(scope.kind === "sources" ? "financial_activity_v" : "transactions")
    .select("balance_after_rwf")
    .eq("workspace_id", workspaceId)
    .not("balance_after_rwf", "is", null)
    .neq("dedupe_state", "merged")
    .lt("occurred_at", beforeUtc.toISOString());
  if (scope.kind === "sources") {
    query = query.in("financial_source_id", scope.sourceIds);
  }
  const { data, error } = await query
    .order("occurred_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`fetchBalanceBefore failed: ${error.message}`);
  }
  return data?.balance_after_rwf ?? null;
}

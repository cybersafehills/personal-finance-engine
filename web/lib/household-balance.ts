import type { SupabaseClient } from "@supabase/supabase-js";

// A household transaction keeps its balance in transaction_balances, not on
// the row (20270204000000). Signed-in readers get it back under their own
// access rules; the service role bypasses those, so it asks explicitly.

/**
 * The held balance of one transaction, or null. Pass the signed-in person's
 * client: its access rules are the only check. A failed lookup hides the
 * balance and nothing else.
 */
export async function heldBalanceFor(
  session: SupabaseClient,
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
  service: SupabaseClient,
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

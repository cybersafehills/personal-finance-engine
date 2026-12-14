import "server-only";
import { supabaseSession } from "../supabase-session-server";
import { allRows } from "../all-rows";
import { getActiveWorkspaceId } from "../queries";
import {
  findTransferCandidates,
  type TransferCandidateTransaction,
} from "../transfer-detection";

// Self-transfer detection reads. First domain slice peeled out of the
// 3k-line web/lib/queries.ts (assessment item 10): a leaf domain nothing
// else in queries.ts depends on. queries.ts re-exports these so every
// existing `from ".../lib/queries"` import keeps working.

const TRANSFER_LOOKBACK_DAYS = 60;

type Row = {
  id: string;
  account_id: string;
  direction: "in" | "out";
  currency: string;
  principal_effect_rwf: number | null;
  occurred_at: string;
  accounts: { name: string } | null;
};

export type TransferCandidateDisplay = {
  outTransactionId: string;
  outAccountName: string;
  outOccurredAt: string;
  inTransactionId: string;
  inAccountName: string;
  inOccurredAt: string;
  amountMinor: number;
  currency: string;
  amountDiffPercent: number;
  hoursApart: number;
};

/**
 * Heuristic self-transfer suggestions - see web/lib/transfer-detection.ts
 * for the matching algorithm itself. Bounded to the last 60 days (not the
 * whole transaction history) and excludes any transaction already present
 * in transfer_links (linked OR dismissed) so a reviewed transaction is
 * never re-suggested.
 */
export async function getTransferCandidates(): Promise<
  TransferCandidateDisplay[]
> {
  const supabase = await supabaseSession();
  // A link must join two transactions of one Space, so only suggest those.
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return [];
  const sinceIso = new Date(
    Date.now() - TRANSFER_LOOKBACK_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  // Both reads must be complete: a missing link would offer a pair that has
  // already been reviewed, and missing rows would hide real pairs.
  let rows: Row[];
  let reviewed: { id: string; out_transaction_id: string; in_transaction_id: string }[];
  try {
    [rows, reviewed] = await Promise.all([
      allRows<Row>((after) =>
        supabase
          .from("transactions")
          .select(
            "id, account_id, direction, currency, principal_effect_rwf, occurred_at, accounts!transactions_account_id_fkey(name)",
          )
          .eq("workspace_id", workspaceId)
          .in("direction", ["in", "out"])
          .eq("settlement_state", "settled")
          .neq("dedupe_state", "merged")
          .gte("occurred_at", sinceIso)
          .gt("id", after)
          .order("id")
          .limit(1000)
          .overrideTypes<Row[], { merge: false }>()
      ),
      allRows((after) =>
        supabase
          .from("transfer_links")
          .select("id, out_transaction_id, in_transaction_id")
          .eq("workspace_id", workspaceId)
          .gt("id", after)
          .order("id")
          .limit(1000)
      ),
    ]);
  } catch (error) {
    console.error("getTransferCandidates failed:", (error as Error).message);
    return [];
  }

  const reviewedIds = new Set<string>();
  for (const row of reviewed) {
    reviewedIds.add(row.out_transaction_id);
    reviewedIds.add(row.in_transaction_id);
  }

  const eligible = rows.filter(
    (row) => !reviewedIds.has(row.id) && row.principal_effect_rwf !== null,
  );

  const forMatching: TransferCandidateTransaction[] = eligible.map((row) => ({
    id: row.id,
    accountId: row.account_id,
    direction: row.direction,
    amountMinor: BigInt(Math.abs(row.principal_effect_rwf!)),
    occurredAt: row.occurred_at,
    currency: row.currency,
  }));

  const byId = new Map(eligible.map((row) => [row.id, row]));
  const candidates = findTransferCandidates(forMatching);

  return candidates.map((c) => {
    const out = byId.get(c.outTransactionId)!;
    const incoming = byId.get(c.inTransactionId)!;
    return {
      outTransactionId: c.outTransactionId,
      outAccountName: out.accounts?.name ?? "Unknown account",
      outOccurredAt: out.occurred_at,
      inTransactionId: c.inTransactionId,
      inAccountName: incoming.accounts?.name ?? "Unknown account",
      inOccurredAt: incoming.occurred_at,
      amountMinor: Math.abs(out.principal_effect_rwf!),
      currency: out.currency,
      amountDiffPercent: c.amountDiffPercent,
      hoursApart: c.hoursApart,
    };
  });
}

export type LinkedTransferRow = {
  id: string;
  out_transaction_id: string;
  in_transaction_id: string;
  status: "linked" | "dismissed";
  created_at: string;
};

export async function getTransferLinks(): Promise<LinkedTransferRow[]> {
  const supabase = await supabaseSession();
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return [];
  try {
    const links = await allRows<LinkedTransferRow>((after) =>
      supabase
        .from("transfer_links")
        .select("id, out_transaction_id, in_transaction_id, status, created_at")
        .eq("workspace_id", workspaceId)
        .gt("id", after)
        .order("id")
        .limit(1000)
    );
    // Newest first.
    return links.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  } catch (error) {
    console.error("getTransferLinks failed:", (error as Error).message);
    return [];
  }
}

import { getMessages } from "@/i18n/messages";
import { supabase } from "@/api/supabase";
import { kigaliDateKey, kigaliDayBoundsUtc } from "@/lib/kigali-time";

import { NO_FILTERS, periodStartUtc, type TransactionFilters } from "./filters";
import { sumLifetimeFlow, type LifetimeFlow, type LifetimeRow } from "./lifetime";
import { pickPlausibleBalance, safeSearchTerm, sumTodayTotals } from "./display";
import { computeLocalBalance, serverHasRecord } from "@/offline/balance";
import { getLocalTransaction, listLocalTransactions, type LocalTransaction } from "@/offline/local-store";
import { readableDb } from "@/offline/runtime";

// Read queries, ported from web/lib/queries.ts. Like the web, every query
// runs as the signed-in user under Row Level Security. Home and Transactions
// additionally filter to the selected Space. Rows merged into a
// canonical duplicate (`dedupe_state = 'merged'`) are evidence, never live
// transactions, and are excluded everywhere.

export type TransactionRow = {
  id: string;
  transaction_type: string;
  direction: "in" | "out" | "neutral";
  status: string;
  currency: string;
  amount_rwf: number;
  fee_rwf: number;
  balance_after_rwf: number | null;
  counterparty_name: string | null;
  counterparty_reference: string | null;
  occurred_at: string;
  category: string | null;
  subcategory: string | null;
  category_decision_status: string;
  suggested_category: string | null;
  settlement_state?: string | null;
  principal_effect_rwf?: number | null;
  fee_effect_rwf?: number | null;
  /** Present for rows read from this device: whether the server has this change yet. */
  sync_state?: "local_only" | "pending" | "syncing" | "synced" | "conflict" | "failed";
  sync_error?: string | null;
};

function fromLocal(row: LocalTransaction): TransactionRow {
  return {
    id: row.id,
    transaction_type: row.transaction_type,
    direction: row.direction as TransactionRow["direction"],
    status: row.status,
    currency: row.currency,
    amount_rwf: row.amount_rwf,
    fee_rwf: row.fee_rwf,
    balance_after_rwf: row.balance_after_rwf,
    counterparty_name: row.counterparty_name,
    counterparty_reference: row.counterparty_reference,
    occurred_at: row.occurred_at,
    category: row.category,
    subcategory: row.subcategory,
    category_decision_status: row.category_decision_status,
    suggested_category: row.suggested_category,
    settlement_state: row.settlement_state,
    principal_effect_rwf: row.principal_effect_rwf,
    fee_effect_rwf: row.fee_effect_rwf,
    sync_state: row.sync_state,
    sync_error: row.sync_error,
  };
}

const COLUMNS =
  "id, transaction_type, direction, status, currency, amount_rwf, fee_rwf, balance_after_rwf, counterparty_name, counterparty_reference, occurred_at, category, subcategory, category_decision_status, suggested_category, settlement_state, principal_effect_rwf, fee_effect_rwf";

const REVIEW_STATUSES = ["provisional", "suggested", "conflict"];

export const TRANSACTIONS_PAGE_SIZE = 50;

/** Thrown for any failed read; screens show a retry state. */
export class QueryError extends Error {}

function client() {
  if (!supabase) throw new QueryError(getMessages().common.notConnected);
  return supabase;
}

export type CurrentBalance = {
  /** The provider-confirmed figure (from synced transactions). */
  amountRwf: number;
  asOfIso: string;
  /** Net effect of entries saved on this device that the server hasn't confirmed; 0 or absent when none. */
  pendingEffectRwf?: number;
  pendingCount?: number;
};

export async function getCurrentBalance(workspaceId?: string | null): Promise<CurrentBalance | null> {
  if (workspaceId === null) throw new QueryError(getMessages().activity.txn.selectSpaceBalance);
  const local = readableDb();
  if (local) {
    const rows = await local.all<{
      id: string; occurred_at: string; balance_after_rwf: number | null; principal_effect_rwf: number | null;
      fee_effect_rwf: number | null; settlement_state: string | null; sync_state: string; server_updated_at: string | null; direction: string; dedupe_state: string;
    }>(
      `SELECT id, occurred_at, balance_after_rwf, principal_effect_rwf, fee_effect_rwf, settlement_state, sync_state, server_updated_at, direction, dedupe_state FROM transactions WHERE dedupe_state <> 'merged' AND currency = 'RWF' ${workspaceId ? "AND workspace_id = ?" : ""} ORDER BY occurred_at DESC, id DESC`,
      workspaceId ? [workspaceId] : [],
    );
    const confirmedRows = rows
      .filter((r) => serverHasRecord(r) && r.balance_after_rwf !== null)
      .slice(0, 5)
      .map((r) => ({ ...r, balance_after_rwf: r.balance_after_rwf as number }));
    const confirmed = pickPlausibleBalance(confirmedRows);
    if (!confirmed) return null;
    const { pendingEffectRwf, pendingCount } = computeLocalBalance(rows);
    return { ...confirmed, pendingEffectRwf, pendingCount };
  }
  // The view, not the table: it adds household balances back for the people
  // allowed to see them.
  let query = client()
    .from("financial_activity_v")
    .select("balance_after_rwf, occurred_at, direction, principal_effect_rwf")
    .not("balance_after_rwf", "is", null)
    .neq("dedupe_state", "merged")
    .order("occurred_at", { ascending: false })
    .order("created_at", { ascending: false })
    // A handful, not just the newest: see pickPlausibleBalance.
    .limit(5)
    .eq("currency", "RWF");
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data, error } = await query;
  if (error) throw new QueryError(error.message);
  return pickPlausibleBalance(data ?? []);
}

const PAGE_ROWS = 1000;
// A runaway guard, not a limit anyone should reach.
const MAX_TOTAL_ROWS = 50_000;

/**
 * Every row of a query the API would otherwise cut at 1,000, without saying so.
 * Keyed on id (not an offset), so a change made while reading cannot make one
 * row count twice or another be skipped.
 */
async function readAllById<T>(
  page: (after: string) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: (T & { id: string })[] = [];
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    const { data, error } = await page(after);
    if (error) throw new QueryError(error.message);
    if (!data?.length) return rows;
    rows.push(...(data as (T & { id: string })[]));
    if (rows.length > MAX_TOTAL_ROWS) throw new QueryError(getMessages().activity.txn.tooManyToTotal);
    after = rows[rows.length - 1].id;
  }
}

export async function getTodayTotals(
  nowIso: string,
): Promise<{ spentRwf: number; receivedRwf: number }> {
  const { startUtc, endUtc } = kigaliDayBoundsUtc(kigaliDateKey(nowIso));
  const local = readableDb();
  if (local) {
    // Includes entries saved on this device that are still syncing; failed ones are excluded.
    const rows = await local.all<{ direction: string; principal_effect_rwf: number | null; fee_effect_rwf: number | null }>(
      "SELECT direction, principal_effect_rwf, fee_effect_rwf FROM transactions WHERE settlement_state = 'settled' AND currency = 'RWF' AND dedupe_state <> 'merged' AND sync_state <> 'failed' AND occurred_at >= ? AND occurred_at <= ?",
      [startUtc.toISOString(), endUtc.toISOString()],
    );
    return sumTodayTotals(rows);
  }
  const rows = await readAllById<Parameters<typeof sumTodayTotals>[0][number]>((after) =>
    client()
      .from("transactions")
      .select("id, direction, principal_effect_rwf, fee_effect_rwf")
      .eq("settlement_state", "settled")
      .eq("currency", "RWF")
      .neq("dedupe_state", "merged")
      .gte("occurred_at", startUtc.toISOString())
      .lte("occurred_at", endUtc.toISOString())
      .gt("id", after)
      .order("id", { ascending: true })
      .limit(PAGE_ROWS)
  );
  return sumTodayTotals(rows);
}

export async function getTransactions({
  offset = 0,
  limit = TRANSACTIONS_PAGE_SIZE,
  q,
  filters = NO_FILTERS,
  category,
  nowIso = new Date().toISOString(),
  workspaceId,
  accountId,
}: {
  offset?: number;
  limit?: number;
  q?: string;
  filters?: TransactionFilters;
  /** Exactly this category; "Uncategorized" means none, like the web's ?category=. */
  category?: string;
  nowIso?: string;
  workspaceId?: string | null;
  accountId?: string;
} = {}): Promise<TransactionRow[]> {
  if (workspaceId === null) throw new QueryError(getMessages().activity.txn.selectSpaceTransactions);
  const local = readableDb();
  if (local) {
    const term = q ? safeSearchTerm(q) : "";
    const since = periodStartUtc(filters.period, nowIso);
    const rows = await listLocalTransactions(local, {
      limit,
      offset,
      category,
      q: term || undefined,
      direction: filters.direction !== "all" ? filters.direction : undefined,
      needsReview: filters.needsReview || undefined,
      sinceIso: since ?? undefined,
      workspaceId,
      accountId,
    });
    return rows.map(fromLocal);
  }
  let query = client()
    .from("transactions")
    .select(COLUMNS)
    .neq("dedupe_state", "merged")
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit - 1);

  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  if (accountId) query = query.eq("account_id", accountId);
  if (category) {
    query = category === "Uncategorized" ? query.is("category", null) : query.eq("category", category);
  }
  if (filters.direction !== "all") query = query.eq("direction", filters.direction);
  if (filters.needsReview) query = query.in("category_decision_status", REVIEW_STATUSES);
  const since = periodStartUtc(filters.period, nowIso);
  if (since) query = query.gte("occurred_at", since);

  const term = q ? safeSearchTerm(q) : "";
  if (term) {
    query = query.or(
      `counterparty_name.ilike.%${term}%,counterparty_reference.ilike.%${term}%,category.ilike.%${term}%`,
    );
  }

  const { data, error } = await query;
  if (error) throw new QueryError(error.message);
  return (data ?? []) as TransactionRow[];
}

export async function getTransactionById(id: string): Promise<TransactionRow | null> {
  const local = readableDb();
  if (local) {
    const row = await getLocalTransaction(local, id);
    if (row) return fromLocal(row);
    // Merged and voided rows are not kept on the phone, but can still be opened.
    return getServerTransaction(id).catch(() => null);
  }
  return getServerTransaction(id);
}

async function getServerTransaction(id: string): Promise<TransactionRow | null> {
  const { data, error } = await client()
    .from("transactions")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new QueryError(error.message);
  const row = (data as TransactionRow | null) ?? null;
  if (row && row.balance_after_rwf === null) {
    return { ...row, balance_after_rwf: await heldBalanceFor(id) };
  }
  return row;
}

/**
 * A household transaction keeps its balance off the row. The access rules on
 * transaction_balances decide who gets it; a failed lookup hides only that.
 */
async function heldBalanceFor(id: string): Promise<number | null> {
  const { data, error } = await client()
    .from("transaction_balances")
    .select("balance_after_rwf")
    .eq("transaction_id", id)
    .maybeSingle();
  if (error || !data) return null;
  return (data as { balance_after_rwf: number }).balance_after_rwf;
}

export async function getReviewQueue(): Promise<TransactionRow[]> {
  const { data, error } = await client()
    .from("transactions")
    .select(COLUMNS)
    .in("category_decision_status", REVIEW_STATUSES)
    .neq("dedupe_state", "merged")
    .order("occurred_at", { ascending: false })
    .limit(100);
  if (error) throw new QueryError(error.message);
  return (data ?? []) as TransactionRow[];
}

export async function getReviewQueueCount(workspaceId?: string | null): Promise<number> {
  if (workspaceId === null) throw new QueryError(getMessages().activity.txn.selectSpaceReview);
  let query = client()
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .in("category_decision_status", REVIEW_STATUSES)
    .neq("dedupe_state", "merged");
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { count, error } = await query;
  if (error) throw new QueryError(error.message);
  return count ?? 0;
}

export type LifetimeTotals = LifetimeFlow & { accountCreatedIso: string | null };

/**
 * All-time totals sent and received (web `getLifetimeFlowTotals`): settled
 * transactions, merged duplicates and moves between the person's own wallets
 * excluded. The view, not the table: only it says which rows are such moves.
 * Read a page at a time because the
 * API returns at most 1,000 rows per request; summing one request would
 * silently stop at 1,000 transactions.
 */
export async function getLifetimeFlowTotals(workspaceId?: string | null): Promise<LifetimeTotals> {
  if (workspaceId === null) throw new QueryError(getMessages().activity.txn.selectSpaceTotals);
  const db = client();
  const rows = await readAllById<LifetimeRow>((after) => {
    let query = db
      .from("financial_activity_v")
      .select("id, direction, principal_effect_rwf, fee_effect_rwf, is_own_transfer")
      .eq("settlement_state", "settled")
      .eq("currency", "RWF")
      .neq("dedupe_state", "merged")
      .gt("id", after)
      .order("id", { ascending: true })
      .limit(PAGE_ROWS);
    if (workspaceId) query = query.eq("workspace_id", workspaceId);
    return query;
  });
  const { data: userData } = await db.auth.getUser();
  return { ...sumLifetimeFlow(rows), accountCreatedIso: userData.user?.created_at ?? null };
}

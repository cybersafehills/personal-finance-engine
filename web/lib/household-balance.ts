// A household transaction keeps its balance in transaction_balances, not on
// the row (20270204000000). Signed-in readers get it back under their own
// access rules; the service role bypasses those, so it asks explicitly.

import { completeRows } from "./all-rows.ts";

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

/**
 * Which balances a scheduled report may read; report-access.ts decides it.
 */
export type BalanceScope =
  | { kind: "unrestricted" }
  | { kind: "sources"; sourceIds: string[] }
  | { kind: "none" };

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

type Baseline = {
  amount: number;
  accountId: string;
  asOf: string;
  recordedAt: string;
};

export type BalanceAt = {
  amountRwf: number | null;
  /** Recorded activity was added to the last known balance, as the wallet on Home does. */
  estimated: boolean;
};

type EffectRow = {
  id: string;
  occurred_at: string;
  created_at: string;
  principal_effect_rwf: number | string | null;
  fee_effect_rwf: number | string | null;
  settlement_state: string;
  affects_balance: boolean | null;
};

/**
 * The balance a report shows for `beforeUtc` (exclusive): the last known
 * balance plus the settled activity recorded on that wallet after it. An entry
 * added by hand carries no balance of its own, so without this the report said
 * nothing had changed while Home counted it. Same rules as
 * account_balance_baselines_v and balance-status.ts, at a past instant: when
 * something after the last known balance is unsettled, that balance is given
 * unchanged.
 */
export async function fetchReportBalance(
  service: Db,
  workspaceId: string,
  beforeUtc: Date,
  scope: BalanceScope,
): Promise<BalanceAt> {
  const none: BalanceAt = { amountRwf: null, estimated: false };
  if (scope.kind === "none") return none;
  const before = beforeUtc.toISOString();

  let known = service
    .from(scope.kind === "sources" ? "financial_activity_v" : "transactions")
    .select("balance_after_rwf, account_id, occurred_at, created_at")
    .eq("workspace_id", workspaceId)
    .not("balance_after_rwf", "is", null)
    .neq("dedupe_state", "merged")
    .lt("occurred_at", before);
  if (scope.kind === "sources") known = known.in("financial_source_id", scope.sourceIds);
  const { data, error } = await known
    .order("occurred_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`fetchReportBalance failed: ${error.message}`);
  if (!data) return none;
  let baseline: Baseline = {
    amount: Number(data.balance_after_rwf),
    accountId: data.account_id,
    asOf: data.occurred_at,
    recordedAt: data.created_at,
  };
  let stated = false;

  // A balance the person typed in later replaces the provider's. Not in a
  // household: who may see one is decided per source, and these have none.
  if (scope.kind === "unrestricted") {
    const typed = await service
      .from("balance_observations")
      .select("amount_minor, as_of, created_at")
      .eq("workspace_id", workspaceId)
      .eq("account_id", baseline.accountId)
      .lt("as_of", before)
      .order("as_of", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (typed.error) throw new Error(`fetchReportBalance failed: ${typed.error.message}`);
    if (typed.data && Date.parse(typed.data.as_of) >= Date.parse(baseline.asOf)) {
      baseline = {
        amount: Number(typed.data.amount_minor),
        accountId: baseline.accountId,
        asOf: typed.data.as_of,
        recordedAt: typed.data.created_at,
      };
      stated = true;
    }
  }

  const rows = await completeRows<EffectRow>((after) => {
    let later = service
      .from("transactions")
      .select("id, occurred_at, created_at, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance")
      .eq("workspace_id", workspaceId)
      .eq("account_id", baseline.accountId)
      .eq("currency", "RWF")
      .neq("dedupe_state", "merged")
      .gte("occurred_at", baseline.asOf)
      .lt("occurred_at", before);
    if (scope.kind === "sources") later = later.in("financial_source_id", scope.sourceIds);
    return later.gt("id", after).order("id").limit(1000);
  });
  return balanceFrom(baseline, rows, stated);
}

/** Exported for tests. */
export function balanceFrom(
  baseline: { amount: number; asOf: string; recordedAt: string },
  rows: EffectRow[],
  stated = false,
): BalanceAt {
  const from = Date.parse(baseline.asOf);
  const recorded = Date.parse(baseline.recordedAt);
  let amount = baseline.amount;
  let counted = false;
  for (const row of rows) {
    const at = Date.parse(row.occurred_at);
    if (at < from || (at === from && Date.parse(row.created_at) <= recorded)) continue;
    if (row.settlement_state === "pending" || row.settlement_state === "unknown") {
      return { amountRwf: baseline.amount, estimated: stated };
    }
    if (row.settlement_state !== "settled" || row.affects_balance !== true) continue;
    if (row.principal_effect_rwf === null || row.fee_effect_rwf === null) {
      return { amountRwf: baseline.amount, estimated: stated };
    }
    const effect = Number(row.principal_effect_rwf) + Number(row.fee_effect_rwf);
    if (effect === 0) continue;
    amount += effect;
    counted = true;
  }
  return { amountRwf: amount, estimated: stated || counted };
}

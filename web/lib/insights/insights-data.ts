import { completeRows, allRows } from "../all-rows";
import "server-only";
import { supabaseSession } from "../supabase-session-server";
import { linkedTransferIdSet } from "../transfer-exclusion";
import { ownAccountTransactionIds } from "../own-accounts";
import {
  buildEffectiveMap,
  type CounterpartyRef,
  resolveCounterparty,
} from "../counterparties/effective";
import type { InsightFact } from "./insights-math";

// Reads the facts the Insights core needs. Session client => RLS-scoped; the
// service role is never used. Capped so a huge range can't exhaust memory: the
// caller turns `truncated` into a 422 rather than returning wrong totals.

export const MAX_FACT_ROWS = 20_000;

type Row = {
  id: string;
  direction: "in" | "out" | "neutral";
  principal_effect_rwf: number | string | null;
  fee_effect_rwf: number | string | null;
  category: string | null;
  transaction_type: string;
  counterparty_id: string | null;
  counterparty_name: string | null;
  account_id: string | null;
  currency: string;
  settlement_state: string | null;
  occurred_at: string;
};

const COLUMNS =
  "id, direction, principal_effect_rwf, fee_effect_rwf, category, transaction_type, counterparty_id, counterparty_name, account_id, currency, settlement_state, occurred_at";

function settlement(state: string | null): InsightFact["settlement"] {
  if (state === "settled") return "settled";
  if (state === "failed" || state === "reversed") return "failed";
  return "pending"; // pending, unknown, or not yet processed: never counted
}

export async function fetchInsightFacts(
  workspaceId: string,
  from: string,
  to: string,
): Promise<{ facts: InsightFact[]; linked: Set<string>; truncated: boolean }> {
  const supabase = await supabaseSession();
  const data = await allRows<Row>((after) =>
    supabase.from("transactions").select(COLUMNS)
      .eq("workspace_id", workspaceId).neq("dedupe_state", "merged")
      .gte("occurred_at", from).lt("occurred_at", to)
      .gt("id", after).order("id").limit(1000), MAX_FACT_ROWS + 1)
    .catch((error: Error) => {
      throw new Error(`fetchInsightFacts: ${error.message}`);
    });

  const rows = (data ?? []) as Row[];
  const truncated = rows.length > MAX_FACT_ROWS;
  const kept = truncated ? rows.slice(0, MAX_FACT_ROWS) : rows;

  const links = await completeRows((after) =>
    supabase.from("transfer_links").select("id,out_transaction_id,in_transaction_id")
      .eq("workspace_id", workspaceId).eq("status", "linked").gt("id", after).order("id").limit(1000)
  ).catch(() => {
    throw new Error("Insight transfer classification is unavailable.");
  });
  const cps = await completeRows<CounterpartyRef>((after) =>
    supabase.from("counterparties").select("id,display_name,merged_into_id")
      .eq("workspace_id", workspaceId).gt("id", after).order("id").limit(1000)
  ).catch(() => {
    throw new Error("Insight people are unavailable.");
  });
  const effective = buildEffectiveMap((cps ?? []) as CounterpartyRef[]);

  return {
    facts: kept.map((r) => ({
      id: r.id,
      direction: r.direction,
      principalEffectRwf: Number(r.principal_effect_rwf ?? 0),
      feeEffectRwf: Number(r.fee_effect_rwf ?? 0),
      category: r.category,
      transactionType: r.transaction_type,
      ...resolveCounterparty(r.counterparty_id, r.counterparty_name, effective),
      accountId: r.account_id,
      currency: r.currency,
      settlement: settlement(r.settlement_state),
      // One canonical form: the core compares instants as strings, and "…+00:00" sorts before
      // "….000Z", which put a payment made exactly at midnight in the wrong period.
      occurredAt: new Date(r.occurred_at).toISOString(),
    })),
    linked: new Set([
      ...linkedTransferIdSet(links ?? []),
      ...(await ownAccountTransactionIds(supabase, workspaceId, { strict: true })),
    ]),
    truncated,
  };
}

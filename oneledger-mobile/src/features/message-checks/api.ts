import { supabase } from "@/api/supabase";
import type { ManualTransactionArgs } from "@/features/manual/input";
import type { ManualEntryIds } from "@/features/manual/actions";

// "Check this": a message OneLedger could not read with certainty. The server
// decides what deserves a question and shows it only to the person whose phone
// sent it (supabase/migrations/20270418000000_message_checks.sql). Nothing is
// recorded until they answer.

export type CheckReason = "unclear_outcome" | "money_returned" | "loan" | "unclear_details" | "which_wallet";

export type MessageCheck = {
  id: string;
  accountId: string;
  reason: CheckReason;
  /** What could be made out: a suggestion for the form, or null. */
  amount: number | null;
  direction: "in" | "out" | null;
  counterparty: string | null;
  occurredAt: string;
  message: string;
};

type Row = {
  id: string;
  account_id: string;
  reason: CheckReason;
  amount_rwf: number | string | null;
  direction: "in" | "out" | null;
  counterparty_name: string | null;
  occurred_at: string;
  message: string;
};

export async function listMessageChecks(spaceId: string | null): Promise<MessageCheck[]> {
  if (!supabase || !spaceId) return [];
  const { data, error } = await supabase.rpc("list_message_checks", { p_workspace_id: spaceId });
  if (error) throw new Error("message_checks_unavailable");
  return ((data ?? []) as Row[]).map((row) => ({
    id: row.id,
    accountId: row.account_id,
    reason: row.reason,
    amount: row.amount_rwf === null ? null : Number(row.amount_rwf),
    direction: row.direction,
    counterparty: row.counterparty_name,
    occurredAt: row.occurred_at,
    message: row.message,
  }));
}

/** Answered on another phone, or gone: there is nothing left to ask. */
export class CheckClosedError extends Error {}

const refuse = (message: string): never => {
  if (/already_answered|not_found_or_forbidden/.test(message)) throw new CheckClosedError(message);
  throw new Error("message_check_failed");
};

export async function dismissMessageCheck(id: string, answer: "not_completed" | "not_transaction"): Promise<void> {
  if (!supabase) return refuse("");
  const { error } = await supabase.rpc("dismiss_message_check", { p_id: id, p_answer: answer });
  if (error) refuse(error.message);
}

/** Saves the entry and the answer together. The same ids make a retry safe. */
export async function recordMessageCheck(id: string, args: ManualTransactionArgs, ids: ManualEntryIds): Promise<void> {
  if (!supabase) return refuse("");
  const { error } = await supabase.rpc("record_message_check", {
    p_id: id,
    p_op_id: ids.opId,
    p_transaction_id: ids.transactionId,
    p_account_id: args.p_account_id,
    p_transaction_type: args.p_transaction_type,
    p_direction: args.p_direction,
    p_amount_minor: args.p_amount_minor,
    p_fee_minor: args.p_fee_minor,
    p_counterparty_name: args.p_counterparty_name,
  });
  if (error) refuse(error.message);
}

import "server-only";
import { supabaseSession } from "./supabase-session-server";
import { getActiveWorkspaceId, getSpaceMemberDirectory } from "./queries";
import {
  type CorrectionSource,
  correctionDraft,
  type ManualTransactionDraft,
} from "./transaction-void-rules";

// Reads for voided transactions (20270409000000). Kept apart from
// TRANSACTION_COLUMNS so the ledger keeps working if this website is ever live
// before that migration: a failed read here only hides the Remove action.

export type TransactionVoidState = {
  /** The signed-in person may write to this transaction. */
  canChange: boolean;
  voided: { at: string; by: string | null; reason: string | null } | null;
};

export async function getTransactionVoidState(id: string): Promise<TransactionVoidState | null> {
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("transactions")
    .select("workspace_id, dedupe_state, voided_at, voided_by, void_reason")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  // A merged duplicate is already out of every total.
  if (data.dedupe_state === "merged" && !data.voided_at) return null;

  const { data: canChange } = await supabase.rpc("is_workspace_member", {
    ws_id: data.workspace_id,
    min_role: "member",
  });
  let by: string | null = null;
  if (data.voided_by) {
    const { data: auth } = await supabase.auth.getUser();
    by = auth.user?.id === data.voided_by
      ? "you"
      : (await getSpaceMemberDirectory(data.workspace_id))
        .find((m) => m.userId === data.voided_by)?.displayName ?? null;
  }
  return {
    canChange: canChange === true,
    voided: data.voided_at ? { at: data.voided_at, by, reason: data.void_reason } : null,
  };
}

/** The add form prefilled from a transaction the person can see, or null. */
export async function getCorrectionDraft(id: string): Promise<ManualTransactionDraft | null> {
  const supabase = await supabaseSession();
  const { data } = await supabase
    .from("transactions")
    .select("account_id, transaction_type, direction, currency, amount_rwf, fee_rwf, occurred_at, counterparty_name, category, notes")
    .eq("id", id)
    .not("voided_at", "is", null)
    .maybeSingle();
  return data ? correctionDraft(data as CorrectionSource) : null;
}

export type VoidedTransaction = {
  id: string;
  transaction_type: string;
  currency: string;
  amount_rwf: number;
  counterparty_name: string | null;
  counterparty_reference: string | null;
  occurred_at: string;
  voided_at: string;
  void_reason: string | null;
};

/** Voided transactions of the active Space, newest void first; null when they can't be read. */
export async function getVoidedTransactions(): Promise<VoidedTransaction[] | null> {
  const workspaceId = await getActiveWorkspaceId();
  if (!workspaceId) return [];
  const supabase = await supabaseSession();
  const { data, error } = await supabase
    .from("transactions")
    .select("id, transaction_type, currency, amount_rwf, counterparty_name, counterparty_reference, occurred_at, voided_at, void_reason")
    .eq("workspace_id", workspaceId)
    .not("voided_at", "is", null)
    .order("voided_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error("getVoidedTransactions failed:", error.message);
    return null;
  }
  return data as VoidedTransaction[];
}

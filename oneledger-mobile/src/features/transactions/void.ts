import { supabase } from "@/api/supabase";
import type { ManualForm, ManualTransactionType } from "@/features/manual/input";
import { MANUAL_TYPES } from "@/features/manual/input";
import { selectedWorkspaceId } from "@/features/spaces/selected-space";
import { getMessages, lookup } from "@/i18n/messages";
import { formatTime, kigaliDateKey } from "@/lib/kigali-time";
import { removeSyncedTransaction } from "@/offline/local-store";
import { notifyDataChanged, writableDb } from "@/offline/runtime";

import { getSpaceMembers } from "./detail";

// Removing a wrong transaction (void_transaction, 20270409000000). The server
// keeps the row as a record and leaves it out of every total; this needs a
// connection, because only the server can say who may do it. The reads are kept
// apart from the transaction's own columns, so if they fail only this action is
// missing, never the transaction.

export const VOID_REASONS = ["wrong_details", "entered_twice", "did_not_happen", "other"] as const;
export type VoidReason = (typeof VOID_REASONS)[number];

export type VoidState = {
  canChange: boolean;
  voided: { at: string; by: "you" | { name: string } | null; reason: string | null } | null;
};

export class VoidError extends Error {}

export const voidReasonLabel = (reason: string | null): string =>
  lookup(getMessages().activity.voiding.reasons, reason ?? "other") ?? getMessages().activity.voiding.reasons.other;

/** null: unknown, or nothing to offer (not saved to the server yet, or merged into another). */
export async function getVoidState(id: string): Promise<VoidState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("transactions")
    .select("workspace_id, dedupe_state, voided_at, voided_by, void_reason")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as {
    workspace_id: string;
    dedupe_state: string;
    voided_at: string | null;
    voided_by: string | null;
    void_reason: string | null;
  };
  if (row.dedupe_state === "merged" && !row.voided_at) return null;

  const { data: canChange } = await supabase.rpc("is_workspace_member", { ws_id: row.workspace_id, min_role: "member" });
  let by: "you" | { name: string } | null = null;
  if (row.voided_by) {
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user?.id === row.voided_by) by = "you";
    else {
      const members = await getSpaceMembers(row.workspace_id).catch(() => []);
      const name = members.find((m) => m.userId === row.voided_by)?.displayName;
      by = name ? { name } : null;
    }
  }
  return {
    canChange: canChange === true,
    voided: row.voided_at ? { at: row.voided_at, by, reason: row.void_reason } : null,
  };
}

/** The database's refusal codes in plain words. */
export function voidErrorMessage(message: string): string {
  const t = getMessages().activity.voiding;
  if (message.includes("linked_to_payment")) return t.linkedToPayment;
  if (message.includes("linked_to_bill")) return t.linkedToBill;
  if (message.includes("already_merged")) return t.alreadyMerged;
  if (message.includes("transaction_not_found")) return t.notAllowed;
  return t.failed;
}

export async function voidTransaction(id: string, reason: VoidReason): Promise<void> {
  if (!supabase) throw new VoidError(getMessages().common.notConnected);
  const { error } = await supabase.rpc("void_transaction", { p_transaction_id: id, p_reason: reason });
  if (error) throw new VoidError(voidErrorMessage(error.message));
  // The copy on this phone goes at once, so its totals are right even if the next
  // sync is late. The sync then says the same thing.
  const local = writableDb();
  if (local) await removeSyncedTransaction(local, id).catch(() => {});
  notifyDataChanged();
}

/** The transaction comes back to this phone with the next sync (the caller starts one). */
export async function restoreTransaction(id: string): Promise<void> {
  if (!supabase) throw new VoidError(getMessages().common.notConnected);
  const { error } = await supabase.rpc("restore_transaction", { p_transaction_id: id });
  if (error) throw new VoidError(voidErrorMessage(error.message));
  notifyDataChanged();
}

export type VoidedRow = {
  id: string;
  transaction_type: string;
  currency: string;
  amount_rwf: number;
  counterparty_name: string | null;
  occurred_at: string;
  void_reason: string | null;
};

export async function listVoided(): Promise<VoidedRow[]> {
  if (!supabase) throw new VoidError(getMessages().common.notConnected);
  const { data, error } = await supabase
    .from("transactions")
    .select("id, transaction_type, currency, amount_rwf, counterparty_name, occurred_at, void_reason")
    .eq("workspace_id", selectedWorkspaceId())
    .not("voided_at", "is", null)
    .order("voided_at", { ascending: false })
    .limit(200);
  if (error) throw new VoidError(getMessages().activity.voiding.listFailed);
  return (data ?? []) as VoidedRow[];
}

export type CorrectionSource = {
  account_id: string | null;
  transaction_type: string;
  direction: string;
  currency: string;
  amount_rwf: number;
  fee_rwf: number;
  occurred_at: string;
  counterparty_name: string | null;
  notes: string | null;
};
export type CorrectionDraft = Pick<ManualForm, "transactionType" | "direction" | "amountText" | "feeText" | "counterpartyName" | "notes"> & {
  accountId: string | null;
  dateText: string;
  timeText: string;
};

// The names automatic recording uses for the form's own types.
const SAME_AS: Record<string, ManualTransactionType> = {
  transfer_out: "send_money",
  transfer_in: "money_received",
  cash_out: "cash_withdrawal",
  cash_in: "cash_deposit",
};

/** Exact typed text: 50000 RWF is "50000", 1250 EUR cents is "12.50". */
function amountText(minor: number, currency: string): string {
  if (currency.trim() === "RWF") return String(minor);
  const digits = String(minor).padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** The add form filled in from a voided transaction, ready to correct. */
export function correctionDraft(row: CorrectionSource): CorrectionDraft {
  const direction = row.direction === "in" ? "in" : "out";
  const type = SAME_AS[row.transaction_type] ?? row.transaction_type;
  // Only a type the form offers for that direction.
  const known = MANUAL_TYPES.find((k) => k.key === type && k.direction === direction);
  return {
    accountId: row.account_id,
    transactionType: known?.key ?? "other",
    direction,
    amountText: amountText(row.amount_rwf, row.currency),
    feeText: direction === "out" && row.fee_rwf > 0 ? amountText(row.fee_rwf, row.currency) : "",
    dateText: kigaliDateKey(row.occurred_at),
    timeText: formatTime(row.occurred_at),
    counterpartyName: row.counterparty_name ?? "",
    notes: row.notes ?? "",
  };
}

/** null when it can't be read or was never voided: the form then starts empty. */
export async function getCorrectionDraft(id: string): Promise<CorrectionDraft | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("transactions")
    .select("account_id, transaction_type, direction, currency, amount_rwf, fee_rwf, occurred_at, counterparty_name, notes")
    .eq("id", id)
    .not("voided_at", "is", null)
    .maybeSingle();
  return error || !data ? null : correctionDraft(data as CorrectionSource);
}

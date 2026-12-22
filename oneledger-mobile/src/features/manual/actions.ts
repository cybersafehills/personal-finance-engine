import { selectedWorkspaceId } from "@/features/spaces/selected-space";
import { supabase } from "@/api/supabase";
import type { SupportedCurrency } from "@/lib/money";

import type { ManualAccount, ManualTransactionArgs } from "./input";
import { getMessages } from "@/i18n/messages";

// Database calls for adding a transaction by hand. Same insert the web's
// "Add transaction" does, as the signed-in user: Row Level Security decides
// what they may write, so no server route is needed.

export class ManualEntryError extends Error {}

const CURRENCIES: readonly SupportedCurrency[] = ["RWF", "EUR", "USD"];

/** Active accounts a manual transaction can belong to (RLS-scoped). */
export async function listManualAccounts(): Promise<ManualAccount[]> {
  if (!supabase) throw new ManualEntryError(getMessages().account.manual.notConnected);
  const { data, error } = await supabase
    .from("accounts")
    .select("id, name, currency, workspace_id")
    .eq("workspace_id", selectedWorkspaceId())
    .eq("is_active", true)
    .is("archived_at", null)
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw new ManualEntryError(getMessages().account.manual.accountsFailed);
  return (data ?? [])
    // A currency the app cannot format is left out rather than mislabelled.
    .filter((row) => CURRENCIES.includes(row.currency as SupportedCurrency))
    .map((row) => ({
      id: row.id as string,
      name: row.name as string,
      workspaceId: row.workspace_id as string,
      currency: row.currency as SupportedCurrency,
    }));
}

/** Chosen once per entry and sent again unchanged on every retry of it. */
export type ManualEntryIds = { opId: string; transactionId: string };

/**
 * Creates the transaction through sync_create_manual_transaction and returns its
 * id. The ids make a retry safe: if the first try reached the server and only
 * the answer was lost, the server returns that same entry instead of a second one. Signed-in users cannot INSERT into `transactions` directly (ingestion is
 * the only writer); this function is the one audited path. It checks the
 * caller owns the account's workspace and re-validates every field.
 */
export async function createManualTransaction(args: ManualTransactionArgs, ids: ManualEntryIds): Promise<string> {
  if (!supabase) throw new ManualEntryError(getMessages().account.manual.notConnected);
  const { data, error } = await supabase.rpc("sync_create_manual_transaction", {
    p_op_id: ids.opId,
    p_id: ids.transactionId,
    ...args,
  });
  if (error || !data) {
    const message = error?.message ?? "";
    throw new ManualEntryError(
      message.includes("not_found_or_forbidden")
        ? getMessages().account.manual.forbidden
        : /invalid_(time)/.test(message)
          ? getMessages().account.manual.badTime
          : getMessages().account.manual.saveFailed,
    );
  }
  return ids.transactionId;
}

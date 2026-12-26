import { supabase } from "@/api/supabase";
import { selectedWorkspaceId } from "@/features/spaces/selected-space";
import { getMessages } from "@/i18n/messages";

import { cleanBankNumber } from "./bank-number-format";

// The full number of the person's own bank accounts, so "my Equity account" can be
// picked when sending. The database only gives a number back to the person who owns
// that account; it is never logged, and never part of the Space's shared contacts.

/** The person's own numbers in this Space, by account. Empty when they can't be read. */
export async function loadBankNumbers(workspaceId: string): Promise<Record<string, string>> {
  if (!supabase) return {};
  try {
    const { data, error } = await supabase.from("wallet_account_numbers").select("account_id, account_number").eq("workspace_id", workspaceId);
    if (error) return {};
    return Object.fromEntries((data ?? []).map((row) => [row.account_id as string, row.account_number as string]));
  } catch {
    return {};
  }
}

/** Saves the number of one of the person's own bank accounts; an empty one removes it. */
export async function saveBankNumber(accountId: string, text: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const errors = getMessages().spaces.wallets.errors;
  const words = getMessages().spaces.wallets.bank;
  if (!supabase) return { ok: false, message: errors.notConnected };
  if (text.trim() && !cleanBankNumber(text)) return { ok: false, message: words.numberInvalid };
  const { error } = await supabase.rpc("set_wallet_account_number", { p_workspace_id: selectedWorkspaceId(), p_account_id: accountId, p_number: text.trim() });
  if (!error) return { ok: true };
  if (error.message === "mfa_required") return { ok: false, message: errors.mfa };
  if (error.message === "invalid_account_number") return { ok: false, message: words.numberInvalid };
  return { ok: false, message: error.message === "wallet_not_found" ? words.numberNotYours : errors.updateFailed };
}

export type OwnBank = { accountId: string; name: string; number: string };

/** The person's own bank accounts that can receive money by number, by name. */
export async function loadOwnBanks(workspaceId: string): Promise<OwnBank[]> {
  if (!supabase) return [];
  const numbers = await loadBankNumbers(workspaceId);
  const ids = Object.keys(numbers);
  if (!ids.length) return [];
  const { data, error } = await supabase.from("accounts").select("id, name").in("id", ids).eq("currency", "RWF").is("archived_at", null).order("name");
  if (error) return [];
  return (data ?? []).map((row) => ({ accountId: row.id as string, name: row.name as string, number: numbers[row.id as string] }));
}

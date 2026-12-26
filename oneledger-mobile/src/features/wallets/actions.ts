import { supabase } from "@/api/supabase";
import { planLimitOutcome, planLimitText } from "@/features/plan/limit-message";
import { selectedWorkspaceId } from "@/features/spaces/selected-space";
import { cleanBankNumber } from "./bank-number-format";
import { getMessages } from "@/i18n/messages";

const errors = () => getMessages().spaces.wallets.errors;

export async function makeDefaultWallet(accountId: string) {
  if (!supabase) return { ok: false, message: errors().notConnected };
  const { error } = await supabase.rpc("set_default_wallet", { p_workspace_id: selectedWorkspaceId(), p_account_id: accountId });
  return error ? { ok: false, message: errors().defaultFailed } : { ok: true };
}
export async function addWallet(input: { name: string; provider: string; currency: string; /** A bank account's own number. */ number?: string }) {
  if (!supabase) return { ok: false, message: errors().notConnected };
  const number = input.provider === "bank" ? input.number?.trim() : undefined;
  if (number && !cleanBankNumber(number)) return { ok: false, message: getMessages().spaces.wallets.bank.numberInvalid };
  const common = { p_workspace_id: selectedWorkspaceId(), p_name: input.name.trim(), p_currency: input.currency };
  const { data, error } = number
    ? await supabase.rpc("create_bank_wallet", { ...common, p_number: number })
    : await supabase.rpc("create_supported_wallet", { ...common, p_provider: input.provider });
  if (!error) return { ok: true, id: data as string };
  if (error.message === "mfa_required") return { ok: false, message: errors().mfa };
  const limit = planLimitOutcome(error);
  return { ok: false, planLimit: !!limit, message: limit ? planLimitText(limit.error) : errors().addFailed };
}

type WalletEdit =
  | { action: "rename"; name: string }
  | { action: "archive" | "restore" };

export async function manageWallet(accountId: string, edit: WalletEdit) {
  if (!supabase) return { ok: false as const, message: errors().notConnected };
  try {
    const { error } = await supabase.rpc("manage_wallet", {
      p_workspace_id: selectedWorkspaceId(),
      p_account_id: accountId,
      p_action: edit.action,
      ...(edit.action === "rename" ? { p_name: edit.name.trim() } : {}),
    });
    if (!error) return { ok: true as const };
    if (error.message === "mfa_required") {
      return { ok: false as const, message: errors().mfa };
    }
    // Restoring counts against the plan like adding does.
    const limit = planLimitOutcome(error);
    if (limit) return { ok: false as const, planLimit: true, message: planLimitText(limit.error) };
  } catch {
    // Connection loss and a changed Space use the same retry state.
  }
  return { ok: false as const, message: errors().updateFailed };
}

import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseSession } from "./supabase-session-server";
import type { CreditKind, CreditStatus } from "../shared/pricing-policy";

export async function getPricingCredits(workspaceId: string): Promise<CreditStatus | null> {
  const { data, error } = await (await supabaseSession()).rpc("pricing_credit_status", { p_workspace: workspaceId });
  if (error || !data || typeof data !== "object") return null;
  return data as CreditStatus;
}
/**
 * Holds the credits of one use. `units` is 1, or 2 for a detailed or multi-account statement; the
 * database turns that into credits (credit_costs). `userId` is who is spending: once the Space's
 * plan credits run out, only that person's own bought or reward credits can pay, and only when
 * `boughtOk` (false for unattended work).
 */
export async function reserveCredit(db: SupabaseClient, workspaceId: string, kind: CreditKind, key: string, units = 1, boughtOk = true, userId: string | null = null): Promise<"acquired" | "disabled" | "exhausted" | "reserved" | "committed"> {
  const { data, error } = await db.rpc("pricing_reserve_credit", {
    p_workspace: workspaceId, p_kind: kind, p_key: key, p_units: units, p_bought_ok: boughtOk, p_user: userId,
  });
  if (error || !["acquired", "disabled", "exhausted", "reserved", "committed"].includes(data)) throw new Error("Could not reserve plan credits.");
  return data;
}
export async function finishCredit(db: SupabaseClient, workspaceId: string, kind: CreditKind, key: string, commit: boolean): Promise<void> {
  const { error } = await db.rpc("pricing_finish_credit", { p_workspace: workspaceId, p_kind: kind, p_key: key, p_commit: commit });
  if (error) throw new Error("Could not finalize plan credits.");
}
export function creditError(error: { message?: string } | null | undefined): string | null {
  const kind = error?.message?.match(/credits_exhausted:([a-z_]+)/)?.[1];
  return kind ? "You don't have enough credits for this. See Plan & billing for your balance and reset date." : null;
}

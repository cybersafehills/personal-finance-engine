import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseSession } from "./supabase-session-server";
import type { CreditKind, CreditStatus } from "../shared/pricing-policy";

export async function getPricingCredits(workspaceId: string): Promise<CreditStatus | null> {
  const { data, error } = await (await supabaseSession()).rpc("pricing_credit_status", { p_workspace: workspaceId });
  if (error || !data || typeof data !== "object") return null;
  return data as CreditStatus;
}
export async function reserveCredit(db: SupabaseClient, workspaceId: string, kind: CreditKind, key: string, cost = 1): Promise<"acquired" | "disabled" | "exhausted" | "reserved" | "committed"> {
  const { data, error } = await db.rpc("pricing_reserve_credit", {
    p_workspace: workspaceId, p_kind: kind, p_key: key, p_cost: cost,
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
  return kind ? "Your monthly credits for this feature, and any credits from inviting friends, are used. See Plan & billing for your allowance and reset date." : null;
}

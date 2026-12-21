import { supabase } from "@/api/supabase";
import { isPlan, type Plan } from "../../../../web/shared/plans";
import type { SpaceCreditStatus } from "./credit-balance";

export type { SpaceCreditStatus } from "./credit-balance";

export type PlanState = {
  /** The plan in force: the billed plan, or free access given by OneLedger if that is higher. */
  plan: Plan;
  /** What billing says, whatever has been given for free. */
  storedPlan: Plan;
  trialEndsAt: string | null;
  /** The trial end is set and still ahead. */
  onTrial: boolean;
  /** Free access, given by OneLedger or earned by inviting. endsAt null means no end date. */
  granted: { plan: Plan; endsAt: string | null; earned: boolean } | null;
};

/**
 * The Space's plan, readable by its members. As on the web, a Space with no row is
 * on Free. Unlike the web, a failed read throws: the app must not
 * tell someone on a paid plan that they are on Free.
 */
export async function loadPlan(workspaceId: string, now: number = Date.now()): Promise<PlanState> {
  if (!supabase) throw new Error("not configured");
  const { data, error } = await supabase.rpc("get_space_plan", { p_workspace: workspaceId });
  if (error) throw error;
  if (!isPlan(data?.plan) || !isPlan(data.stored_plan)) throw new Error("unknown plan");
  const trialEndsAt = (data.trial_ends_at as string | null | undefined) ?? null;
  return {
    plan: data.plan,
    storedPlan: data.stored_plan,
    trialEndsAt,
    onTrial: trialEndsAt !== null && Date.parse(trialEndsAt) > now,
    granted: isPlan(data.granted_plan) ? { plan: data.granted_plan, endsAt: (data.grant_expires_at as string | null) ?? null, earned: data.grant_source === "referral" } : null,
  };
}

export async function loadCredits(workspaceId: string): Promise<SpaceCreditStatus | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("pricing_credit_status", { p_workspace: workspaceId });
  if (error || !data || typeof data !== "object") return null;
  return data as SpaceCreditStatus;
}

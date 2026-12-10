import { supabase } from "@/api/supabase";
import { isPlan, type Plan } from "../../../../web/shared/plans";

export type PlanState = {
  plan: Plan;
  trialEndsAt: string | null;
  /** The trial end is set and still ahead. */
  onTrial: boolean;
};

/**
 * The Space's stored plan, read under row-level security. As on the web, a Space
 * with no row is on Free. Unlike the web, a failed read throws: the app must not
 * tell someone on a paid plan that they are on Free.
 */
export async function loadPlan(workspaceId: string, now: number = Date.now()): Promise<PlanState> {
  if (!supabase) throw new Error("not configured");
  const { data, error } = await supabase.from("workspace_plans").select("plan,trial_ends_at").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw error;
  if (data && !isPlan(data.plan)) throw new Error("unknown plan");
  const trialEndsAt = (data?.trial_ends_at as string | null | undefined) ?? null;
  return {
    plan: data ? (data.plan as Plan) : "free",
    trialEndsAt,
    onTrial: trialEndsAt !== null && Date.parse(trialEndsAt) > now,
  };
}

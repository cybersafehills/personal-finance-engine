import "server-only";

import { isFeatureGatingEnabled } from "./feature-switch.ts";
import { supabaseSession } from "../supabase-session-server";
import {
  type Entitlement,
  isPlan,
  type Plan,
  planHasEntitlement,
} from "./plans.ts";

// Server-side entitlement resolution (ADR 0015 / master prompt section
// 52). Mirrors lib/experience-mode/gate.ts: an env flag decides whether
// entitlement checks are LIVE, the plan itself is read per-workspace from
// get_space_plan (members only: the billed plan, or free access given by the
// Platform Owner if that is higher), and the tier -> capability map stays in
// plans.ts.
//
//   ENTITLEMENTS_ENABLED    - master switch. Off (default) => every
//                             entitlement check returns true, i.e. exactly
//                             today's behavior, nothing restricted.
//   ENTITLEMENTS_ALLOWLIST  - optional comma-separated workspace-id
//                             allowlist for a staged rollout.
//
// An entitlement NEVER gates a user's own data, export, deletion, or
// security (assessment section 7) - see plans.ts.

export function isEntitlementsEnabled(workspaceId: string | null): boolean {
  if (process.env.ENTITLEMENTS_ENABLED !== "true") return false;
  const raw = process.env.ENTITLEMENTS_ALLOWLIST?.trim();
  if (!raw) return true;
  if (!workspaceId) return false;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .includes(workspaceId);
}

export type WorkspacePlanState = {
  plan: Plan;
  trialEndsAt: string | null;
  /** trialEndsAt is set and still in the future. */
  onTrial: boolean;
  /** True when entitlement checks are live for this workspace right now. */
  enforced: boolean;
  fourPlanEnabled?: boolean;
  lookupFailed?: boolean;
  /** Free access, separate from billing: given by OneLedger, or earned by inviting friends. endsAt null = no end date. */
  granted: { plan: Plan; endsAt: string | null; earned: boolean } | null;
};

function computeOnTrial(trialEndsAt: string | null): boolean {
  return trialEndsAt != null && Date.parse(trialEndsAt) > Date.now();
}

/**
 * The plan in force for the workspace. Always reads the real state (so the Billing
 * & Plan page shows the truth even while enforcement is dark); `free` on
 * a missing row, a read failure, or no active workspace.
 */
export async function getWorkspacePlanState(
  workspaceId: string | null,
): Promise<WorkspacePlanState> {
  const enforced = isEntitlementsEnabled(workspaceId);
  if (!workspaceId) {
    return { plan: "free", trialEndsAt: null, onTrial: false, enforced, granted: null };
  }

  try {
    const supabase = await supabaseSession();
    const { data, error } = await supabase.rpc("get_space_plan", { p_workspace: workspaceId });
    if (error || !data) throw new Error("Plan lookup failed");

    const trialEndsAt = (data?.trial_ends_at as string | null) ?? null;
    return {
      plan: isPlan(data?.plan) ? data.plan : "free",
      trialEndsAt,
      onTrial: computeOnTrial(trialEndsAt),
      enforced,
      fourPlanEnabled: data?.four_plan_enabled === true,
      granted: isPlan(data?.granted_plan)
        ? { plan: data.granted_plan, endsAt: (data.grant_expires_at as string | null) ?? null, earned: data.grant_source === "referral" }
        : null,
    };
  } catch {
    // Pre-migration or any read failure: fall back to free, never throw.
    return { plan: "free", trialEndsAt: null, onTrial: false, enforced, lookupFailed: true, granted: null };
  }
}

export async function getWorkspacePlan(
  workspaceId: string | null,
): Promise<Plan> {
  return (await getWorkspacePlanState(workspaceId)).plan;
}

/**
 * Does this workspace currently have `entitlement`?
 *
 * When enforcement is dark for the workspace this returns `true` - the
 * whole point of the flag is that no behavior changes until it is on.
 * When live, it checks the stored plan against the tier map. A trial is
 * modelled by storing the target plan on the row (assigned_by='trial' +
 * trial_ends_at), so no special-casing is needed here; a cron/admin
 * downgrades when the window closes.
 */
export async function workspaceHasEntitlement(
  workspaceId: string | null,
  entitlement: Entitlement,
): Promise<boolean> {
  const state = await getWorkspacePlanState(workspaceId);
  if (state.lookupFailed) return false;
  if (!state.enforced && !state.fourPlanEnabled) return true;
  return planHasEntitlement(state.plan, entitlement);
}

/**
 * Does this workspace's plan include a plan-gated FEATURE? Unlike workspaceHasEntitlement this is
 * driven by FEATURE_GATING_ENABLED (feature-switch.ts), not ENTITLEMENTS_ENABLED: it returns true
 * for everyone until that switch is on. Read errors fall back to the stored-plan default
 * (free), so only call this where "not included" degrades to hiding or refusing the feature,
 * never to touching the user's own data.
 */
export async function workspaceHasFeature(
  workspaceId: string | null,
  entitlement: Entitlement,
): Promise<boolean> {
  const state = await getWorkspacePlanState(workspaceId);
  if (!workspaceId || state.lookupFailed) return false;
  if (!isFeatureGatingEnabled(workspaceId) && !state.fourPlanEnabled) return true;
  return planHasEntitlement(state.plan, entitlement);
}

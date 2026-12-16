"use server";

import { redirect } from "next/navigation";
import { supabaseSession } from "../../../lib/supabase-session-server";
import { parsePlanLimitError } from "../../../shared/plan-limits.ts";
import { hashToken } from "../../../lib/credentials";
import { setActiveWorkspace } from "../../settings/workspace/actions";
import { trackSpacesEvent } from "../../../lib/spaces/analytics";
import { logSpacesError } from "../../../lib/spaces/monitoring";

export type AcceptInviteResult = { ok: true } | { ok: false; error: string };

export async function acceptInvite(token: string): Promise<AcceptInviteResult> {
  const tokenHash = await hashToken(token);
  const supabase = await supabaseSession();

  const { data: workspaceId, error } = await supabase.rpc(
    "accept_workspace_invite",
    { p_token_hash: tokenHash },
  );

  if (error && parsePlanLimitError(error)) {
    // The invite is fine; the Space is full. Say so, and keep the invite usable.
    return {
      ok: false,
      error: "This Space has reached the number of people its plan includes. Ask the owner to make room, then try this link again.",
    };
  }
  if (error || !workspaceId) {
    if (error) logSpacesError("accept_invite", error);
    return { ok: false, error: "This invite is invalid or has expired." };
  }

  trackSpacesEvent("invite_accepted");
  await setActiveWorkspace(workspaceId);
  // Land on the onboarding checklist - scoped to what this member
  // actually has to set up. For an organization member/viewer that has
  // nothing of their own to configure, getOnboardingState() reports the
  // checklist disabled and /get-started forwards to the dashboard.
  redirect("/get-started");
}

import { supabase } from "@/api/supabase";
import { config } from "@/lib/config";

import { clearDraft, loadDraft, reconcileWithAccount } from "./draft";
import type { SetupState } from "../onboarding/service";

/**
 * Once the account state is known (after sign-in or confirmation), decides what happens to
 * the answers kept on this phone. Someone whose setup is already complete never has them
 * applied: they are deleted. A new account saves them with one server-validated call and
 * deletes them on success; on failure they stay, to try again at the next launch.
 */
export async function applyDraftAfterSignIn(state: SetupState | null): Promise<void> {
  if (!config?.growthOnboarding) return;
  try {
    const draft = await loadDraft();
    const decision = reconcileWithAccount(draft, state ? { setupCompleted: state.step === "completed" } : null);
    if (decision === "discard") return await clearDraft();
    if (decision !== "apply" || !draft || !supabase) return;
    if (Object.keys(draft.answers).length === 0 && Object.keys(draft.attribution).length === 0) return await clearDraft();
    const { error } = await supabase.rpc("save_onboarding_personalization", {
      p_flow_version: draft.v,
      p_answers: draft.answers,
      p_acquisition: draft.attribution,
    });
    if (!error) await clearDraft();
  } catch {
    // Best effort: first-run answers never keep anyone out of the app.
  }
}

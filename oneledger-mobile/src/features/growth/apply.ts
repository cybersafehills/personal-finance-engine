import { supabase } from "@/api/supabase";
import { config } from "@/lib/config";

import { clearDraft, loadDraft, reconcileWithAccount, saveDraft } from "./draft";
import { saveGrowthProfile } from "./profile";
import { transferPreaccountTelemetry } from "./preaccount-events";
import { connectGrowthTelemetry } from "./telemetry";
import type { SetupState } from "../onboarding/service";

/**
 * Once the account state is known (after sign-in or confirmation), decides what happens to
 * the answers kept on this phone. Someone whose setup is already complete never has them
 * applied: they are deleted. A new account saves them with one server-validated call and
 * deletes them on success; on failure they stay, to try again at the next launch.
 */
export async function applyDraftAfterSignIn(state: SetupState | null, userId?: string): Promise<void> {
  if (!config?.growthOnboarding) return;
  try {
    const draft = await loadDraft();
    if (draft?.userId && draft.userId !== userId) return await clearDraft();
    const decision = reconcileWithAccount(draft, state ? { setupCompleted: state.step === "completed" } : null);
    if (decision === "discard") return await clearDraft();
    if (decision !== "apply" || !draft || !supabase) return;
    // Someone who skipped every question may still have agreed to measurement on the account step.
    if (Object.keys(draft.answers).length === 0 && Object.keys(draft.attribution).length === 0 && draft.analyticsConsent !== true) return await clearDraft();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.id !== userId) return;
    await saveDraft({ ...draft, userId });
    await saveGrowthProfile({ answers: draft.answers, acquisition: draft.attribution, selection: draft.selection,
      source: draft.selectionSource ?? "recommended", analyticsConsent: draft.analyticsConsent === true, paywallSeen: false }, userId);
    await transferPreaccountTelemetry(user.id, draft.analyticsConsent === true);
    await connectGrowthTelemetry(user.id, draft.analyticsConsent === true);
    await clearDraft();
  } catch {
    // Best effort: first-run answers never keep anyone out of the app.
  }
}

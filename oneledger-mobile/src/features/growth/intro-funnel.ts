import { trackGrowth } from "./analytics";
import type { Draft } from "./draft";
import { configurationProps } from "./useQuestionDraft";

/** The step id that marks answering every question and reaching the account (the console counts it). */
export const INTRO_DONE_STEP = "intro";

/**
 * How the person left the questions: skipped to sign-up from a screen, or answered them all.
 * Consent is only asked on the account step, after this happened, so it is reported once the
 * person agrees (never before). Ids are fixed, so agreeing twice reports it once.
 */
export function trackIntroExit(draft: Draft): void {
  if (draft.step !== "account" && draft.step !== "verify") return;
  const config = configurationProps(draft.configurationId);
  if (draft.introSkipped) {
    if (draft.introSkippedFrom) trackGrowth("onboarding_step_skipped", { step: `intro_from_${draft.introSkippedFrom}`, ...config }, `intro-skip-${draft.introSkippedFrom}`);
    return;
  }
  trackGrowth("onboarding_step_completed", { step: INTRO_DONE_STEP, ...config }, "intro-done");
}

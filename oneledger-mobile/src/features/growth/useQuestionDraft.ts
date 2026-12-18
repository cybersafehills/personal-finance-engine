// What the guided questions keep between screens and launches, shared by the plain question
// screen and the drawn journey so both save, resume and report the same way.
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";

import { loadPendingSignup } from "@/features/auth/pending-signup";

import { trackGrowth } from "./analytics";
import { parseHandoff } from "./attribution";
import { loadGrowthConfiguration } from "./configuration";
import { INTRO_SCREEN_IDS, draftStep, emptyDraft, loadDraft, onDraftConsent, saveDraft, updateDraft, type Draft, type IntroScreen } from "./draft";
import type { Answers, StepId } from "./flow";
import { connectPreaccountTelemetry } from "./preaccount-events";
import { resolveSelection } from "./recommendation";

const stamp = () => Date.now();
export const configurationProps = (id?: string) => id ? { configuration: `cfg_${id.replaceAll("-", "")}` } : {};

/**
 * Loads the draft once. `onArrive` is told where the person had got to (null when new) and
 * answers "left" if it has already sent them somewhere else.
 */
export function useQuestionDraft(onArrive: (at: StepId | null, draft: Draft, pendingEmail: string | null) => "stay" | "left") {
  const params = useLocalSearchParams<Record<string, string>>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    let active = true;
    void Promise.all([loadDraft(), loadPendingSignup(), loadGrowthConfiguration()]).then(([saved, pendingEmail, configuration]) => {
      if (!active) return;
      const now = stamp();
      const query = new URLSearchParams(Object.entries(params ?? {}).filter(([, v]) => typeof v === "string") as [string, string][]).toString();
      const handoff = parseHandoff(query, "app_link");
      const starting = saved ?? { ...emptyDraft(now), questionOrder: configuration?.order, configurationId: configuration?.id };
      const next = updateDraft(starting, { attribution: handoff.attribution, selection: saved?.selectionSource === "explicit" ? undefined : handoff.selection ?? undefined, selectionSource: saved?.selectionSource === "explicit" ? "explicit" : handoff.selection ? "marketing" : saved?.selectionSource }, now);
      const at = saved?.step ? draftStep(next, false) : null;
      if (onArrive(at, next, pendingEmail) === "left") return;
      if (at && at !== "account" && at !== "verify") trackGrowth("onboarding_resumed", { step: at }, `resume-${now}`);
      setDraft(next);
      if (!started.current) { started.current = true; trackGrowth("onboarding_started", {}, `start-${now}`); }
    });
    return () => { active = false; };
    // The route params are read once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Consent is asked on the account step, over these screens: take its answer, so a later save here keeps it.
  useEffect(() => onDraftConsent((given) => setDraft((d) => (d ? { ...d, analyticsConsent: given } : d))), []);

  const answers: Answers = useMemo(() => draft?.answers ?? {}, [draft?.answers]);
  const consent = draft?.analyticsConsent;
  const configurationId = draft?.configurationId;
  useEffect(() => {
    if (consent === undefined) return;
    const stop = connectPreaccountTelemetry(consent);
    if (consent) trackGrowth("onboarding_started", configurationProps(configurationId), `consented-start-${Date.now()}`);
    return stop;
  }, [consent, configurationId]);
  const resolved = useMemo(() => resolveSelection({ explicit: draft?.selectionSource !== "marketing" ? draft?.selection ?? null : null, marketing: draft?.selectionSource === "marketing" ? draft.selection : null, answers }), [draft?.selection, draft?.selectionSource, answers]);

  function commit(patch: Parameters<typeof updateDraft>[1]) {
    const next = updateDraft(draft ?? emptyDraft(stamp()), patch, stamp());
    setDraft(next);
    void saveDraft(next).catch(() => setProblem("Your progress could not be saved on this phone. Try again before continuing."));
  }

  /** Keeps the plan choice and moves the draft on to the account. True when saved. */
  async function toAccount(extra: { introSkipped?: boolean; introSkippedFrom?: IntroScreen }): Promise<boolean> {
    // The choice is kept; the account comes next. Nothing is charged or granted.
    const next = updateDraft(draft ?? emptyDraft(stamp()), { step: "account", selection: { plan: resolved.plan, interval: resolved.interval }, selectionSource: resolved.source, ...extra }, stamp());
    setSaving(true);
    try { await saveDraft(next); setDraft(next); return true; }
    catch { setProblem("Your choices could not be saved. Try again."); return false; }
    finally { setSaving(false); }
  }

  /** The end of the questions: keeps the plan choice before an account is made. True when saved. */
  async function saveChoices(from: StepId): Promise<boolean> {
    if (saving) return false;
    setProblem(null);
    trackGrowth("onboarding_step_completed", { step: from, plan: resolved.plan, interval: resolved.interval, source: resolved.source }, `done-${from}-${stamp()}`);
    trackGrowth("registration_started", {}, `registration-start-${stamp()}`);
    // Someone who skipped, came back and answered them all is no longer a skip.
    return toAccount({ introSkipped: false });
  }

  /**
   * "Skip to sign-up" from any screen before the account. Answers given so far are kept; a
   * missing intent leaves the plan suggestion at its default. Reported as a skip whose step
   * names where it happened (an event the server already accepts). True when saved.
   */
  async function skipToAccount(from: StepId): Promise<boolean> {
    if (saving) return false;
    setProblem(null);
    trackGrowth("onboarding_step_skipped", { step: `intro_from_${from}`, ...configurationProps(configurationId) }, `skip-intro-${from}-${stamp()}`);
    trackGrowth("registration_started", {}, `registration-start-${stamp()}`);
    const screen = (INTRO_SCREEN_IDS as readonly string[]).includes(from) ? (from as IntroScreen) : undefined;
    return toAccount({ introSkipped: true, introSkippedFrom: screen });
  }

  return { draft, answers, resolved, configurationId, problem, saving, commit, saveChoices, skipToAccount };
}

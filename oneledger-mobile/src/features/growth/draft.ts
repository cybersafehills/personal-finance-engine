import { deviceStore } from "@/lib/device-store";

import { mergeFirstTouch, type Attribution } from "./attribution";
import { FLOW_VERSION, questionOrder, reconcileAnswers, resumeStep, sanitizeAnswers, type Answers, type StepId, type OptionalQuestion } from "./flow";
import type { Choice } from "./recommendation";
import type { SelectionSource } from "../../../../web/shared/growth-profile";
import { clearPreaccountTelemetry } from "./preaccount-events";

// The answers given before an account exists. It lives only in the device's secret store,
// holds ids and a plan choice, and never a password, code, session or payment detail.
// It is deleted once applied, discarded if the person turns out to be an existing user,
// and cleared on sign-out so a shared phone never carries one person's answers to another.

export type Draft = {
  v: number;
  step?: string;
  answers: Answers;
  selection: Choice;
  selectionSource?: SelectionSource;
  analyticsConsent?: boolean;
  userId?: string;
  questionOrder?: OptionalQuestion[];
  /** "Skip to sign-up" was chosen: the questions are not owed, so resume never returns to them. */
  introSkipped?: boolean;
  /** The screen "Skip to sign-up" was chosen on, reported once the person agrees to measurement. */
  introSkippedFrom?: IntroScreen;
  configurationId?: string;
  attribution: Attribution;
  updatedAt: number;
};

const KEY = "growth.onboarding.draft";

/** The screens where "Skip to sign-up" is offered: the welcome and the example, before the questions. */
export const INTRO_SCREEN_IDS = ["welcome", "value"] as const;
export type IntroScreen = (typeof INTRO_SCREEN_IDS)[number];
const isIntroScreen = (v: unknown): v is IntroScreen => typeof v === "string" && (INTRO_SCREEN_IDS as readonly string[]).includes(v);
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const emptyDraft = (now: number): Draft => ({ v: FLOW_VERSION, answers: {}, selection: null, attribution: {}, updatedAt: now });

/**
 * Reads whatever was stored. Corrupt, expired or hostile content yields null. An older flow
 * version keeps the answers it still understands (ids are stable) and drops the step so it
 * is recomputed rather than trusted.
 */
export function parseDraft(raw: string | null, now: number): Draft | null {
  if (!raw || raw.length > 4096) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== "object") return null;
  const d = value as Record<string, unknown>;
  if (typeof d.updatedAt !== "number" || now - d.updatedAt > MAX_AGE_MS || d.updatedAt > now + 60_000) return null;
  const sameVersion = d.v === FLOW_VERSION;
  const sel = d.selection as { plan?: unknown; interval?: unknown } | null;
  const selection: Choice =
    sel && ["personal", "vip", "business"].includes(String(sel.plan)) && ["weekly", "monthly", "yearly"].includes(String(sel.interval))
      ? { plan: sel.plan as "personal" | "vip" | "business", interval: sel.interval as "weekly" | "monthly" | "yearly" }
      : null;
  const att = (d.attribution && typeof d.attribution === "object" ? d.attribution : {}) as Record<string, unknown>;
  const attribution: Attribution = {};
  for (const key of ["source", "medium", "campaign", "referral", "entry"] as const) {
    if (typeof att[key] === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(att[key] as string)) attribution[key] = att[key] as string;
  }
  return {
    v: FLOW_VERSION,
    step: sameVersion && typeof d.step === "string" ? d.step : undefined,
    answers: reconcileAnswers(sanitizeAnswers(d.answers)),
    selection,
    selectionSource: d.selectionSource === "marketing" || d.selectionSource === "recommended" ? d.selectionSource : "explicit",
    analyticsConsent: d.analyticsConsent === true,
    userId: typeof d.userId === "string" ? d.userId : undefined,
    questionOrder: questionOrder(d.questionOrder),
    introSkipped: d.introSkipped === true ? true : undefined,
    introSkippedFrom: isIntroScreen(d.introSkippedFrom) ? d.introSkippedFrom : undefined,
    configurationId: typeof d.configurationId === "string" && /^[0-9a-f-]{36}$/i.test(d.configurationId) ? d.configurationId : undefined,
    attribution,
    updatedAt: d.updatedAt,
  };
}

/** Records an answer or step and returns the new draft; the first marketing touch is preserved. */
export function updateDraft(draft: Draft, patch: { step?: StepId; answers?: Answers; selection?: Choice; selectionSource?: SelectionSource; analyticsConsent?: boolean; introSkipped?: boolean; introSkippedFrom?: IntroScreen; userId?: string; attribution?: Attribution }, now: number): Draft {
  return {
    ...draft,
    v: FLOW_VERSION,
    step: patch.step ?? draft.step,
    answers: patch.answers ? reconcileAnswers({ ...draft.answers, ...patch.answers }) : draft.answers,
    selection: patch.selection === undefined ? draft.selection : patch.selection,
    selectionSource: patch.selectionSource ?? draft.selectionSource,
    analyticsConsent: patch.analyticsConsent ?? draft.analyticsConsent,
    introSkipped: patch.introSkipped ?? draft.introSkipped,
    introSkippedFrom: patch.introSkippedFrom ?? draft.introSkippedFrom,
    userId: patch.userId ?? draft.userId,
    attribution: patch.attribution ? mergeFirstTouch(draft.attribution, patch.attribution) : draft.attribution,
    updatedAt: now,
  };
}

/** Where the flow opens for this draft and context. */
export const draftStep = (draft: Draft, signedIn: boolean): StepId => resumeStep(draft.step, draft.answers, { signedIn, introSkipped: draft.introSkipped });

/**
 * What to do with a stored draft once the account state is known. An existing user (setup
 * already completed) never has local answers applied or kept: they are discarded.
 */
export function reconcileWithAccount(draft: Draft | null, account: { setupCompleted: boolean } | null): "apply" | "discard" | "keep" {
  if (!draft) return "keep";
  if (account === null) return "keep"; // unknown: change nothing
  return account.setupCompleted ? "discard" : "apply";
}

export async function loadDraft(now: number = Date.now()): Promise<Draft | null> {
  try { return parseDraft(await deviceStore.get(KEY), now); } catch { return null; }
}
let writes: Promise<void> = Promise.resolve();
export function saveDraft(draft: Draft): Promise<void> {
  const next = writes.catch(() => {}).then(() => deviceStore.set(KEY, JSON.stringify(draft)));
  writes = next;
  return next;
}
/**
 * The measurement choice can be changed from a screen that does not hold the draft (the
 * account step, over the questions). It is written here, and whoever does hold a copy is told,
 * so a later save from that copy never puts the old choice back.
 */
const consentListeners = new Set<(consent: boolean) => void>();
export function onDraftConsent(listener: (consent: boolean) => void): () => void {
  consentListeners.add(listener);
  return () => { consentListeners.delete(listener); };
}
export async function setDraftConsent(consent: boolean, now: number = Date.now()): Promise<Draft> {
  await writes.catch(() => {});
  const next = updateDraft((await loadDraft(now)) ?? emptyDraft(now), { analyticsConsent: consent }, now);
  await saveDraft(next);
  for (const listener of consentListeners) listener(consent);
  return next;
}

export async function clearDraft(): Promise<void> {
  await writes.catch(() => {});
  await clearPreaccountTelemetry();
  try { await deviceStore.remove(KEY); } catch { /* nothing to clear */ }
}

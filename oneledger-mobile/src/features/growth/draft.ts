import { deviceStore } from "@/lib/device-store";

import { mergeFirstTouch, type Attribution } from "./attribution";
import { FLOW_VERSION, reconcileAnswers, resumeStep, sanitizeAnswers, type Answers, type StepId } from "./flow";
import type { Choice } from "./recommendation";

// The answers given before an account exists. It lives only in the device's secret store,
// holds ids and a plan choice, and never a password, code, session or payment detail.
// It is deleted once applied, discarded if the person turns out to be an existing user,
// and cleared on sign-out so a shared phone never carries one person's answers to another.

export type Draft = {
  v: number;
  step?: string;
  answers: Answers;
  selection: Choice;
  attribution: Attribution;
  updatedAt: number;
};

const KEY = "growth.onboarding.draft";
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
    attribution,
    updatedAt: d.updatedAt,
  };
}

/** Records an answer or step and returns the new draft; the first marketing touch is preserved. */
export function updateDraft(draft: Draft, patch: { step?: StepId; answers?: Answers; selection?: Choice; attribution?: Attribution }, now: number): Draft {
  return {
    ...draft,
    v: FLOW_VERSION,
    step: patch.step ?? draft.step,
    answers: patch.answers ? reconcileAnswers({ ...draft.answers, ...patch.answers }) : draft.answers,
    selection: patch.selection === undefined ? draft.selection : patch.selection,
    attribution: patch.attribution ? mergeFirstTouch(draft.attribution, patch.attribution) : draft.attribution,
    updatedAt: now,
  };
}

/** Where the flow opens for this draft and context. */
export const draftStep = (draft: Draft, signedIn: boolean): StepId => resumeStep(draft.step, draft.answers, { signedIn });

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
export async function saveDraft(draft: Draft): Promise<void> {
  try { await deviceStore.set(KEY, JSON.stringify(draft)); } catch { /* progress is best-effort; the flow still works */ }
}
export async function clearDraft(): Promise<void> {
  try { await deviceStore.remove(KEY); } catch { /* nothing to clear */ }
}

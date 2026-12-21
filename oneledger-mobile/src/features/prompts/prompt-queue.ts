import { useCallback, useEffect, useSyncExternalStore } from "react";

// Anything that opens by itself (a card over the page, a full page, a tour) takes a turn here,
// so two never arrive together. One shows at a time, in PROMPT_ORDER; the next waits until the
// one before is closed and the person has had a quiet moment.
//
// Adding a new self-opening prompt or tour: give it an id below, in the place it should come,
// and show it only while usePromptTurn(...) is true. Cards that sit in a page don't need a turn.

/** First to last. An earlier one that is due, or not decided yet, holds back all later ones. */
export const PROMPT_ORDER = ["update-required", "after-setup", "choose-style", "update", "tour"] as const;
export type PromptId = (typeof PROMPT_ORDER)[number];

/** Quiet time between one prompt closing and the next one opening. */
export const PROMPT_GAP_MS = 1500;
/** A tour waits until the person has had Home to themselves for this long. */
export const TOUR_GAP_MS = 8000;
/** An answer that never comes (no connection) holds the others back this long, then no more. */
export const DECIDE_LIMIT_MS = 15_000;

/**
 * - "deciding": may turn out to be due, so later prompts wait for the answer, up to DECIDE_LIMIT_MS.
 * - "waiting": due, and shown when its turn comes.
 * - "showing": on screen now, whatever the queue says (the person asked for it).
 * - "idle": nothing to show.
 */
export type PromptWish = "deciding" | "waiting" | "showing" | "idle";
type Entry = { wish: Exclude<PromptWish, "idle">; gapMs: number; since: number };

const entries = new Map<PromptId, Entry>();
const listeners = new Set<() => void>();
let lastClosed = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const notify = () => listeners.forEach((listener) => listener());
const overdue = (entry: Entry) => entry.wish === "deciding" && Date.now() - entry.since >= DECIDE_LIMIT_MS;
const anyShowing = () => [...entries.values()].some((entry) => entry.wish === "showing");

/** Gives the turn to the first one in line, now or when its quiet time is over. */
function next() {
  if (timer) clearTimeout(timer);
  timer = undefined;
  if (anyShowing()) return;
  const id = PROMPT_ORDER.find((candidate) => { const entry = entries.get(candidate); return !!entry && !overdue(entry); });
  const entry = id && entries.get(id);
  if (!id || !entry) return;
  if (entry.wish === "deciding") {
    timer = setTimeout(() => { notify(); next(); }, entry.since + DECIDE_LIMIT_MS - Date.now());
    return;
  }
  const wait = Math.max(entry.since, lastClosed) + entry.gapMs - Date.now();
  if (wait > 0) { timer = setTimeout(next, wait); return; }
  entries.set(id, { ...entry, wish: "showing" });
  notify();
}

export function reportPrompt(id: PromptId, wish: PromptWish, gapMs = PROMPT_GAP_MS): void {
  const before = entries.get(id);
  if (wish === "idle") {
    if (!before) return;
    entries.delete(id);
    if (before.wish === "showing") lastClosed = Date.now();
  } else {
    if (before && (before.wish === wish || (before.wish === "showing" && wish === "waiting"))) return;
    entries.set(id, { wish, gapMs, since: Date.now() });
  }
  notify();
  next();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** True while this prompt may be on screen. Keep passing "waiting" until it is closed, then "idle". */
export function usePromptTurn(id: PromptId, wish: PromptWish, gapMs = PROMPT_GAP_MS): boolean {
  const read = useCallback(() => entries.get(id)?.wish === "showing", [id]);
  const turn = useSyncExternalStore(subscribe, read, () => false);
  useEffect(() => { reportPrompt(id, wish, gapMs); }, [id, wish, gapMs]);
  useEffect(() => () => reportPrompt(id, "idle"), [id]);
  return turn && wish !== "idle";
}

const quiet = () => ![...entries].some(([id, entry]) => entry.wish === "showing" || (id !== "tour" && id !== "update" && !overdue(entry)));
/** True when nothing is over the page and no first-run step is still on its way. */
export const usePromptsQuiet = (): boolean => useSyncExternalStore(subscribe, quiet, () => true);

/** Test-only reset. */
export function resetPromptsForTests(): void {
  if (timer) clearTimeout(timer);
  timer = undefined;
  entries.clear();
  lastClosed = 0;
  notify();
}

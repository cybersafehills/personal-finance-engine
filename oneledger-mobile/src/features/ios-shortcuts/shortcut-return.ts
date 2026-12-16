// Coming back from Shortcuts during setup.
//
// Shortcuts reopens OneLedger through a link. Every other link means "go to
// this screen", and going to the setup screen builds a NEW one: the one that
// was waiting for the server's answer is thrown away, and the person lands on
// step 1 with no error. So a return is delivered to the setup screen that is
// already open, and only opens the screen when there isn't one (iOS closed
// OneLedger while Shortcuts was in front).

/** What Shortcuts says about the run. Never proof by itself: the server is still asked. */
export type ShortcutOutcome = "done" | "cancelled" | "failed";

/** The path (after oneledger://) Shortcuts opens for each way a run can end. */
export const SHORTCUT_RETURN_PATHS: Record<ShortcutOutcome, string> = {
  done: "shortcuts/done",
  cancelled: "shortcuts/cancelled",
  failed: "shortcuts/failed",
};

type Listener = (outcome: ShortcutOutcome) => void;
const listeners = new Set<Listener>();

/** The open setup screen listens here for as long as it is mounted. */
export function onShortcutReturn(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * The outcome a system link carries, or null when it is not a return from
 * Shortcuts. Shortcuts adds its own query (`result`, `errorMessage`), which is
 * ignored. A bare `shortcuts` link counts too: with setup open, it must not
 * start setup over either.
 */
export function shortcutOutcome(raw: string): ShortcutOutcome | null {
  const path = raw.split(/[?#]/, 1)[0];
  const match = /^(?:oneledger:\/\/(?:app\/)?|exps?:\/\/[^/]+\/--\/|\/)\/*shortcuts(?:\/(done|cancelled|failed))?\/*$/i.exec(path);
  return match ? ((match[1]?.toLowerCase() as ShortcutOutcome | undefined) ?? "done") : null;
}

/** Hands the outcome to the open setup screen. False when none is open. */
export function deliverShortcutReturn(outcome: ShortcutOutcome): boolean {
  if (listeners.size === 0) return false;
  listeners.forEach((listener) => listener(outcome));
  return true;
}

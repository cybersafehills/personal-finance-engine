// The progress shown at the top of the journey, in two parts so neither feels long: the
// introduction (welcome, the example and five questions) and then the account and setup.
import { getMessages, type Messages } from "@/i18n";

import { JOURNEY_STEPS } from "./steps";

/** Welcome and the example, then the questions. */
export const INTRO_SCREENS = 7;
const LEAD_IN = 2;
export const QUESTION_COUNT = INTRO_SCREENS - LEAD_IN;
/** The account, the code, name, phone, preferences, lock, camp and the plans. */
export const AFTER_INTRO_STEPS = JOURNEY_STEPS.length - INTRO_SCREENS;

export type JourneyProgress = {
  /** Shown beside the bar; null on the welcome and the example, which show no count. */
  count: string | null;
  /** What a screen reader hears for the bar (the "Required" mark is added by the frame). */
  label: string;
  /** How far along the current part the bar is, 0 to 1. */
  done: number;
};

/**
 * `at` is the position in walking order, 0 to 14: during the introduction the place among the
 * screens this person sees (the questions' order can change), after it the place on the path.
 */
export function journeyProgress(at: number, m: Messages = getMessages()): JourneyProgress {
  const i = Math.max(0, Math.min(JOURNEY_STEPS.length - 1, Math.round(at)));
  if (i < INTRO_SCREENS) {
    const done = i / (INTRO_SCREENS - 1);
    if (i < LEAD_IN) return { count: null, label: m.frame.gettingStarted, done };
    const text = m.frame.question(i - LEAD_IN + 1, QUESTION_COUNT);
    return { count: text, label: text, done };
  }
  const n = i - INTRO_SCREENS;
  const text = m.frame.step(n + 1, AFTER_INTRO_STEPS);
  return { count: text, label: text, done: AFTER_INTRO_STEPS > 1 ? n / (AFTER_INTRO_STEPS - 1) : 1 };
}

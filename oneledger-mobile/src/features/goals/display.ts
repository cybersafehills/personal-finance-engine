import { getMessages } from "@/i18n/messages";
import { dayNumber, monthShort } from "@/lib/kigali-time";

import type { Goal, GoalType } from "./types";

export const goalTypeLabel = (type: GoalType): string => getMessages().planning.goals.types[type];

/** "12 Mar 2027" from a YYYY-MM-DD key (no time zone conversion). */
export function dayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  return `${dayNumber(Number(d))} ${monthShort(Number(m) - 1)} ${y}`.replace("  ", " ").trim();
}

/** 0-100 share of the target reached. The database's figure when we have it. */
export function percentComplete(goal: Pick<Goal, "currentMinor" | "targetMinor" | "progress">): number {
  const raw =
    goal.progress?.pctComplete ??
    (goal.targetMinor > 0 ? (goal.currentMinor / goal.targetMinor) * 100 : 0);
  return Math.min(100, Math.max(0, raw));
}

export const isReached = (goal: Pick<Goal, "currentMinor" | "targetMinor">): boolean =>
  goal.targetMinor > 0 && goal.currentMinor >= goal.targetMinor;

/**
 * Plain sentences about pace, from the database's own projection. Only for
 * active goals that are not yet reached; `fmt` formats a minor-unit amount.
 */
export function paceNotes(goal: Goal, fmt: (minor: number) => string): string[] {
  if (goal.status !== "active" || isReached(goal) || !goal.progress) return [];
  const p = goal.progress;
  const notes: string[] = [];
  const words = getMessages().planning.goals;

  if (goal.targetDate) {
    if (p.monthsToTarget !== null && p.monthsToTarget <= 0) {
      notes.push(words.targetPassed(dayLabel(goal.targetDate)));
    } else if (p.requiredMonthlyMinor > 0) {
      notes.push(words.saveMonthly(fmt(p.requiredMonthlyMinor), dayLabel(goal.targetDate)));
    }
  }
  if (p.projectedCompletionDate) {
    notes.push(words.projected(dayLabel(p.projectedCompletionDate)));
  } else {
    notes.push(words.noProjection);
  }
  return notes;
}

const STATUS_RANK = { active: 0, completed: 1, archived: 2 } as const;

/** Active first, then completed, then archived; otherwise the given order. */
export function sortGoals(goals: readonly Goal[]): Goal[] {
  return goals
    .map((g, i) => ({ g, i }))
    .sort((a, b) => STATUS_RANK[a.g.status] - STATUS_RANK[b.g.status] || a.i - b.i)
    .map(({ g }) => g);
}

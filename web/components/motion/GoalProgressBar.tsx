"use client";

import { useState } from "react";
import { SavedTick } from "./SavedTick";

// A goal's bar. The bar moves to its new length when a saved contribution
// comes back from the server; the amounts (children) are always the exact
// saved figures and are never animated. "Goal reached" appears only when the
// goal crosses its target while this page is open, never on later visits.
export function GoalProgressBar({
  percent,
  reached,
  children,
}: {
  percent: number;
  /** From the exact saved amounts, not the rounded percentage. */
  reached: boolean;
  children: React.ReactNode;
}) {
  const [wasReached, setWasReached] = useState(reached);
  const [justReached, setJustReached] = useState(false);
  if (reached !== wasReached) {
    setWasReached(reached);
    setJustReached(reached);
  }

  return (
    <>
      <div className="mb-2 h-2 overflow-hidden rounded-full bg-background" role="presentation">
        <div
          className={`goal-bar h-full ${reached ? "bg-money-positive" : "bg-accent"}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {children}
      <div role="status">
        {justReached && <SavedTick className="goal-reached mt-2">Goal reached</SavedTick>}
      </div>
    </>
  );
}

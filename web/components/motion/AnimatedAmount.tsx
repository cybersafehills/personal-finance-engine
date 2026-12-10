"use client";

import { useEffect, useRef, useState } from "react";
import { duration, shouldTick } from "../../lib/motion/tokens";
import { useReducedMotion } from "./useReducedMotion";

// Number ticker for a CONFIRMED, VISIBLE balance. It cross-rolls the previous
// formatted string out and the new one in; it never calculates or
// interpolates digits, so what is on screen is always an exact, real figure.
// The accessible name is the final value only; the rolling layer is
// aria-hidden. Animation completion means nothing: the final text is rendered
// from the first frame of the change.
//
// Rolls only when: `enabled` (caller vouches the figure is confirmed and not
// masked), same `identity` (e.g. wallet id), a real text change, short text,
// and the user has not asked for reduced motion.
export function AnimatedAmount({
  text,
  identity,
  enabled,
  className,
}: {
  /** Already-formatted amount, e.g. "12,500 RWF". */
  text: string;
  /** Same figure across renders (wallet id). A different identity never rolls. */
  identity: string;
  /** Confirmed and visible. False for pending/estimated/stale/masked values. */
  enabled: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const last = useRef<{ text: string; identity: string } | null>(null);
  const [rolling, setRolling] = useState<{ from: string; id: number } | null>(null);

  useEffect(() => {
    const prev = last.current;
    // A disabled render (masked / not confirmed) forgets the baseline, so the
    // value that follows never rolls from a hidden or unconfirmed one.
    last.current = enabled ? { text, identity } : null;
    if (
      shouldTick({
        prevText: prev?.text ?? null,
        nextText: text,
        prevIdentity: prev?.identity ?? null,
        nextIdentity: identity,
        enabled,
        reduced,
      })
    ) {
      const id = Date.now();
      setRolling({ from: prev!.text, id });
      const t = setTimeout(
        () => setRolling((r) => (r?.id === id ? null : r)),
        duration.moderate,
      );
      return () => clearTimeout(t);
    }
    setRolling(null);
  }, [text, identity, enabled, reduced]);

  return (
    <span className={`relative inline-block ${className ?? ""}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className={rolling ? "ticker-in" : undefined} key={rolling?.id ?? "static"}>
        {text}
      </span>
      {rolling && (
        <span aria-hidden="true" className="ticker-out absolute inset-0 whitespace-nowrap">
          {rolling.from}
        </span>
      )}
    </span>
  );
}

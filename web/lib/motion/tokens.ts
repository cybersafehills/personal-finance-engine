// Web motion tokens: the same scale as the mobile motion system
// (docs/design/motion-system.md). PURE (no imports) so it is unit-tested
// with `deno test`. globals.css mirrors the duration/curve values as CSS
// custom properties (--motion-*); keep the two in step.
//
// Security rules carried over from the mobile doc:
//  - animation is never authorization or proof of success;
//  - only already-formatted text is animated, nothing is interpolated;
//  - pending / estimated / stale amounts are never rolled as if confirmed.

export const duration = {
  instant: 0,
  micro: 90,
  fast: 160,
  standard: 220,
  moderate: 320,
  expressive: 480,
  celebration: 800,
} as const;

export const curve = {
  standard: "cubic-bezier(0.2, 0, 0, 1)",
  decelerate: "cubic-bezier(0, 0, 0, 1)",
  accelerate: "cubic-bezier(0.3, 0, 1, 1)",
  emphasized: "cubic-bezier(0.22, 1, 0.36, 1)",
} as const;

export const gesture = {
  /** Press-and-hold needed to confirm a destructive action. */
  holdMs: 1200,
  /** Shortest hold a caller may configure (guards against accidental taps). */
  minHoldMs: 600,
} as const;

/** The ticker is skipped for long strings (layout stability, cost). */
export const TICKER_MAX_CHARS = 16;

export type TickerInput = {
  prevText: string | null;
  nextText: string;
  prevIdentity: string | null;
  nextIdentity: string;
  /** Caller says this figure is confirmed, visible and animatable. */
  enabled: boolean;
  reduced: boolean;
};

/**
 * Whether to roll prevText -> nextText. Only for a real change of the same
 * figure (same identity), when both ends were enabled (confirmed and visible),
 * motion is allowed and the text is short. Everything else swaps instantly.
 */
export function shouldTick(i: TickerInput): boolean {
  if (!i.enabled || i.reduced) return false;
  if (i.prevText === null || i.prevText === i.nextText) return false;
  if (i.prevIdentity !== i.nextIdentity) return false;
  if (i.prevText.length > TICKER_MAX_CHARS) return false;
  if (i.nextText.length > TICKER_MAX_CHARS) return false;
  return true;
}

/** Hold duration clamped to a safe floor so config can't weaken the gate. */
export function clampHoldMs(ms: number | undefined): number {
  if (ms === undefined || !Number.isFinite(ms)) return gesture.holdMs;
  return Math.max(gesture.minHoldMs, Math.round(ms));
}

/** 0..1 progress of a hold, clamped; the gate opens only at exactly 1. */
export function holdProgress(elapsedMs: number, holdMs: number): number {
  if (!(holdMs > 0) || !(elapsedMs > 0)) return 0;
  return Math.min(1, elapsedMs / holdMs);
}

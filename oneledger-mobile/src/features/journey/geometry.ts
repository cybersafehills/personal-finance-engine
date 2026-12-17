// The landscape's shapes, in design units: each step is one 390 x 844 screen, side by side.
// Pure strings and numbers, so they can be tested without drawing anything.
import { CAST, JOURNEY_STEPS, isListStep } from "./steps";

export const W = 390;
export const H = 844;
export const N = JOURNEY_STEPS.length;
/** Nothing on the ground reaches above this line, so ground pictures start here. */
export const GROUND_TOP = 500;

/** Height of the path under each step. */
export const PY: readonly number[] = [668, 700, 676, 710, 670, 704, 678, 688, 668, 702, 680, 708, 674, 682, 664];

const stepCentre = (i: number) => i * W + W / 2;

export const ROAD = (() => {
  let d = `M ${-W - 60} ${PY[0] + 40} L -60 ${PY[0] + 40} C 40 ${PY[0] + 40}, 90 ${PY[0]}, ${stepCentre(0)} ${PY[0]}`;
  for (let i = 1; i < N; i++) d += ` C ${stepCentre(i - 1) + 190} ${PY[i - 1]}, ${stepCentre(i) - 190} ${PY[i]}, ${stepCentre(i)} ${PY[i]}`;
  return `${d} S ${N * W + 60} ${PY[N - 1] - 60}, ${(N + 1) * W} ${PY[N - 1] - 80}`;
})();

/** A row of rounded hills running the whole way, one screen past each end. */
export function hill(base: number, amp: number, period: number, shift = 0): string {
  const from = -W;
  let d = `M ${from} ${H} L ${from} ${base}`;
  for (let k = 0; from + k * period < (N + 1) * W; k++) {
    const x = from + k * period;
    d += ` Q ${x + period / 2} ${base - (amp * (((k + shift) % 3) + 1)) / 2}, ${x + period} ${base}`;
  }
  return `${d} L ${(N + 1) * W} ${H} Z`;
}

export const HILLS = { far: hill(640, 52, 460), near: hill(674, 40, 330, 1), front: hill(772, 24, 390, 2) };

/** How far along the path has been walked at a step: up to just past Fold. */
export const walkedTo = (i: number): number => i * W + CAST[i][1] + 80;

/** The mountain: far and small at first, close at the end. */
export function mountainAt(i: number): { scale: number; x: number } {
  return { scale: 0.22 + 0.78 * (i / (N - 1)) ** 1.25, x: 320 - i * 4 };
}

/** One closed, uneven line, like a height line on a walking map. */
export function contour(cx: number, cy: number, r: number, seed: number): string {
  const pts = Array.from({ length: 14 }, (_, k) => {
    const t = (k / 14) * Math.PI * 2;
    const d = r * (1 + 0.15 * Math.sin(3 * t + seed) + 0.09 * Math.cos(2 * t + seed * 2));
    return [cx + d * Math.cos(t), cy + d * Math.sin(t)];
  });
  const mid = (k: number) => [(pts[k % 14][0] + pts[(k + 1) % 14][0]) / 2, (pts[k % 14][1] + pts[(k + 1) % 14][1]) / 2].map((v) => v.toFixed(1)).join(",");
  return `M${mid(13)}${pts.map((p, k) => `Q${p.map((v) => v.toFixed(1)).join(",")} ${mid(k)}`).join("")}Z`;
}

/** The faint height lines in a daytime sky, placed differently at every step. */
export function skyContours(i: number, night: boolean): string[] {
  if (night) return [];
  const side = i % 2 ? [W - 6, 14] : [14, W - 6];
  return [[side[0], 330 + ((i * 53) % 150), 6], [side[1], 96 + ((i * 37) % 90), 4]].flatMap(([cx, cy, n], c) =>
    Array.from({ length: n }, (_, k) => contour(cx, cy, 30 + k * 27, i * 1.7 + c * 2.3 + k * 0.12)));
}

/** Stars, thinning a little as the path climbs towards the glow at camp. */
export function stars(i: number, night: boolean): { x: number; y: number; r: number; opacity: number }[] {
  if (!night) return [];
  return Array.from({ length: Math.max(14, 34 - i * 2) }, (_, k) => ({ x: (k * 113 + 17) % W, y: ((k * 71) % 560) + 40, r: k % 5 ? 1 : 1.7, opacity: k % 3 ? 0.35 : 0.6 }));
}

/** Feet height, from the bottom, on the lowest step that has a second button under the first. */
const LOWEST_FEET = 158;
/** What the two buttons take up at the bottom of the screen. */
const FOOTER = 112;

export type Layout = {
  /** Points per design unit. */
  scale: number;
  /** One step's width in points, on a whole pixel so neighbouring pictures meet cleanly. */
  stepWidth: number;
  groundHeight: number;
  /** Little height: smaller title and Fold. */
  compact: boolean;
  /** How far the ground sits below the bottom edge, to make room on short screens. */
  drop: number;
  showFold: boolean;
};

export function layoutFor(step: number, width: number, height: number, fontScale: number, round: (v: number) => number = Math.round, bottomInset = 0): Layout {
  // Very wide screens stop growing with their width, so the ground never fills the screen.
  const scale = Math.min(width / W, height / 700);
  const overflow = Math.max(0, H * scale - height);
  const compact = height < 700;
  return {
    scale,
    stepWidth: round(W * scale),
    groundHeight: round((H - GROUND_TOP) * scale),
    compact,
    // Never so far that the buttons cover Fold.
    drop: round(Math.max(0, Math.min(56, overflow * (step === 0 ? 0.22 : 0.4), LOWEST_FEET * scale - FOOTER - bottomInset))),
    showFold: !(isListStep(step) && (compact || fontScale > 1.15)),
  };
}

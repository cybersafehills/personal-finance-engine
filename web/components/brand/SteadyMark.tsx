import {
  STEADY_CRADLE,
  STEADY_INSERT,
  STEADY_L,
  STEADY_SEAM,
  STEADY_VIEWBOX,
} from "./steady-mark-paths";

/**
 * The Steady mark inline, with addressable parts. At rest it is the canonical
 * olive-and-lime mark. `animated` adds the one-shot assembly (keyframes in
 * SPLASH_CRITICAL_CSS): cradle, then the insert settles into it, then the L.
 * It is decoration only: it never stands for the result of anything.
 */
export function SteadyMark({ animated }: { animated: boolean }) {
  return (
    <svg
      viewBox={STEADY_VIEWBOX}
      className={animated ? "steady steady--animated" : "steady"}
      aria-hidden="true"
      focusable="false"
    >
      <path className="steady-cradle" fill="#384717" fillRule="evenodd" d={STEADY_CRADLE} />
      <path className="steady-l" fill="#384717" fillRule="evenodd" d={STEADY_L} />
      <path className="steady-seam" fill="#BED742" fillRule="evenodd" d={STEADY_SEAM} />
      <path className="steady-insert" fill="#BED742" fillRule="evenodd" d={STEADY_INSERT} />
    </svg>
  );
}

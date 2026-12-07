/**
 * Short ledger strokes fanned around a corner of the stage. Decoration only.
 * One image file, not inline shapes: a couple of hundred shapes in the page made
 * it large enough to be streamed after a loading skeleton.
 */
export function LedgerStrokes({ corner }: { corner: "top-right" | "bottom-left" }) {
  const top = corner === "top-right";
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/oneledger/stage-strokes.svg"
      alt=""
      aria-hidden
      width={360}
      height={360}
      className={`pointer-events-none absolute max-w-none select-none opacity-[0.22] ${
        top ? "right-0 top-0" : "bottom-0 left-0 hidden rotate-180 lg:block"
      }`}
    />
  );
}

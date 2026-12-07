/** Short ledger strokes fanned around a corner of the stage. Decoration only. */
const SIZE = 360;

const STROKES = (() => {
  const out: { x: number; y: number; angle: number }[] = [];
  for (let radius = 70; radius < SIZE; radius += 34) {
    const count = Math.max(4, Math.floor(radius / 20));
    for (let i = 0; i < count; i++) {
      const t = ((i + 0.5) / count) * (Math.PI / 2);
      // Rounded so the server and the browser write the same markup.
      const at = (v: number) => Math.round(v * 10) / 10;
      out.push({ x: at(radius * Math.cos(t)), y: at(radius * Math.sin(t)), angle: at(90 - (t * 180) / Math.PI) });
    }
  }
  return out;
})();

export function LedgerStrokes({ corner }: { corner: "top-right" | "bottom-left" }) {
  const top = corner === "top-right";
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      width={SIZE}
      height={SIZE}
      className={`pointer-events-none absolute fill-brand-lime opacity-[0.22] ${top ? "right-0 top-0" : "bottom-0 left-0 hidden lg:block"}`}
    >
      {STROKES.map((s, i) => {
        const x = top ? SIZE - s.x : s.x;
        const y = top ? s.y : SIZE - s.y;
        return <rect key={i} x={x - 7} y={y - 1.5} width={14} height={3} rx={1.5} transform={`rotate(${s.angle} ${x} ${y})`} />;
      })}
    </svg>
  );
}

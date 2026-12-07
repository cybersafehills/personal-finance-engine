import Image from "next/image";
import type { ReactNode } from "react";

// The console's sign-in screens: the same split stage as the customer app, on a
// near-black olive so staff can't mistake one door for the other. The stage
// keeps its own colours in both themes.

export const AUTH_BUTTON =
  "flex min-h-[3.25rem] w-full items-center justify-center rounded-xl bg-[#384717] px-4 text-base font-semibold text-white hover:opacity-95 disabled:opacity-50";
export const AUTH_INPUT =
  "min-h-[3.25rem] w-full rounded-xl border border-border-strong bg-surface px-3.5 text-[0.9375rem] text-text";
export const AUTH_LABEL = "text-sm font-semibold text-text";

const FOLD = {
  seated: { src: "/brand/fold/seated.webp", width: 640, height: 635 },
  thinking: { src: "/brand/fold/thinking.webp", width: 452, height: 776 },
};

export function AuthStage({
  title,
  lead,
  pose,
  line,
  children,
}: {
  title: string;
  lead: string;
  pose: keyof typeof FOLD;
  line: string;
  children: ReactNode;
}) {
  const fold = FOLD[pose];
  return (
    <main className="flex min-h-screen flex-col lg:flex-row">
      <div className="order-2 flex min-w-0 flex-1 flex-col bg-surface px-6 pb-8 pt-6 lg:order-1 lg:py-10">
        <div className="mx-auto flex w-full max-w-[26rem] items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#384717]">
            <Image src="/brand/steady-mark-reverse.svg" alt="OneLedger" width={34} height={20} unoptimized priority />
          </span>
          <span className="text-sm font-semibold text-text-2">Platform Console</span>
        </div>
        <div className="mx-auto flex w-full max-w-[26rem] flex-col gap-5 py-10 lg:my-auto">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-semibold tracking-tight lg:text-[2.5rem] lg:leading-[2.9rem]">{title}</h1>
            <p className="text-base text-text-2">{lead}</p>
          </div>
          {children}
        </div>
        <p className="mx-auto w-full max-w-[26rem] text-xs text-text-3">© OneLedger {new Date().getFullYear()}</p>
      </div>
      <div className="relative order-1 flex h-48 flex-col items-center justify-end overflow-hidden bg-[#161C0B] lg:order-2 lg:h-auto lg:flex-1 lg:justify-center lg:gap-7 lg:px-10 lg:py-16">
        <LedgerStrokes corner="top-right" />
        <LedgerStrokes corner="bottom-left" />
        <Image
          src={fold.src}
          alt=""
          aria-hidden
          width={fold.width}
          height={fold.height}
          className="pointer-events-none relative h-36 w-auto select-none lg:h-80"
          unoptimized
          priority
        />
        <p className="relative hidden max-w-[26rem] text-center text-[1.625rem] font-medium leading-9 tracking-tight text-[#FAF7EF] lg:block">
          {line}
        </p>
      </div>
    </main>
  );
}

const SIZE = 360;
const STROKES = (() => {
  const out: { x: number; y: number; angle: number }[] = [];
  for (let radius = 70; radius < SIZE; radius += 34) {
    const count = Math.max(4, Math.floor(radius / 20));
    for (let i = 0; i < count; i++) {
      const t = ((i + 0.5) / count) * (Math.PI / 2);
      const at = (v: number) => Math.round(v * 10) / 10;
      out.push({ x: at(radius * Math.cos(t)), y: at(radius * Math.sin(t)), angle: at(90 - (t * 180) / Math.PI) });
    }
  }
  return out;
})();

function LedgerStrokes({ corner }: { corner: "top-right" | "bottom-left" }) {
  const top = corner === "top-right";
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      width={SIZE}
      height={SIZE}
      fill="#BED742"
      className={`pointer-events-none absolute opacity-[0.18] ${top ? "right-0 top-0" : "bottom-0 left-0 hidden lg:block"}`}
    >
      {STROKES.map((s, i) => {
        const x = top ? SIZE - s.x : s.x;
        const y = top ? s.y : SIZE - s.y;
        return <rect key={i} x={x - 7} y={y - 1.5} width={14} height={3} rx={1.5} transform={`rotate(${s.angle} ${x} ${y})`} />;
      })}
    </svg>
  );
}

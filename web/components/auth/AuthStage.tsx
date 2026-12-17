import type { ReactNode } from "react";
import { FoldFigure } from "../brand/FoldFigure";
import { OneLedgerLogo } from "../brand/OneLedgerLogo";
import type { FoldPose } from "../../lib/brand/fold";
import { AuthLookBoot } from "./AuthLookBoot";
import { AuthLookSwitch } from "./AuthLookSwitch";
import { COMPANY_NAME } from "../../shared/company";

// The scene every signed-out screen shares, the same as the phone app's
// sign-in: a night (or day) sky, the OneLedger mark alone in the middle, the
// title and form in one centred column, and Fold standing on the hill. The
// device's clock picks Night or Day (lib/auth-look.ts); the sun/moon button
// flips it. Every colour follows the scene's data-look (globals.css,
// ".auth-scene"), so the forms inside need no knowledge of it.

/** The primary button: the journey's amber with black text, in both looks. */
export const AUTH_BUTTON =
  "flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-full bg-[var(--auth-button)] px-4 text-base font-semibold text-[var(--auth-button-text)] hover:bg-[var(--auth-button-pressed)] active:scale-[0.99] disabled:opacity-50 disabled:active:scale-100";
export const AUTH_INPUT =
  "min-h-[3.25rem] w-full rounded-xl border border-border-strong bg-surface px-3.5 text-[0.9375rem] text-text-primary placeholder:text-text-muted focus:border-accent";
export const AUTH_LABEL = "text-sm font-semibold text-text-primary";
export const AUTH_LINK = "font-semibold text-accent underline underline-offset-4";

function Check() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

// [x%, y%, radius] - a fixed sky, so the page is the same on every load.
const STARS = [
  [6, 14, 1.6], [18, 34, 1.1], [27, 9, 1.3], [41, 22, 1], [55, 6, 1.4], [63, 30, 1.1],
  [84, 26, 1.2], [93, 8, 1.3], [12, 52, 1.2], [88, 48, 1.4], [96, 62, 1],
  [4, 70, 1.1], [33, 46, 0.9], [78, 58, 1],
] as const;

function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg className="auth-when-night absolute inset-0 h-full w-full">
        {STARS.map(([x, y, r]) => (
          <circle key={`${x}-${y}`} cx={`${x}%`} cy={`${y}%`} r={r} className="fill-[var(--scene-star)]" />
        ))}
      </svg>
      <svg
        className="absolute inset-x-0 bottom-0 h-[11rem] w-full lg:h-[13rem]"
        viewBox="0 0 1440 200"
        preserveAspectRatio="none"
      >
        <path d="M0 70 C 400 10, 900 20, 1440 60 L 1440 200 L 0 200 Z" className="fill-[var(--scene-hill-far)]" />
        <path d="M0 115 C 520 70, 1000 80, 1440 120 L 1440 200 L 0 200 Z" className="fill-[var(--scene-hill-near)]" />
        <path d="M-20 150 C 450 120, 950 128, 1460 160" fill="none" strokeWidth={18} strokeLinecap="round" className="stroke-[var(--scene-sand)]" />
        <path d="M0 168 C 500 150, 1000 155, 1440 172 L 1440 200 L 0 200 Z" className="fill-[var(--scene-ground)]" />
      </svg>
    </div>
  );
}

export function AuthStage({
  title,
  lead,
  pose,
  line,
  points = [],
  children,
}: {
  title: string;
  lead?: ReactNode;
  pose: FoldPose;
  /** The one sentence Fold says beside the form, on wide screens. */
  line: string;
  points?: string[];
  children: ReactNode;
}) {
  return (
    <div className="auth-scene relative flex min-h-dvh flex-col bg-background text-text-primary" data-look="night" suppressHydrationWarning>
      <AuthLookBoot />
      <Backdrop />

      <div className="relative flex items-center justify-center px-6 pt-6">
        <span className="auth-when-night"><OneLedgerLogo variant="mark" theme="reverse" height={40} /></span>
        <span className="auth-when-day"><OneLedgerLogo variant="mark" theme="olive-lime" height={40} /></span>
        <div className="absolute right-4 top-4">
          <AuthLookSwitch />
        </div>
      </div>

      <div className="relative mx-auto flex w-full max-w-[26rem] flex-1 flex-col gap-5 px-6 pb-[12.5rem] pt-8 lg:pb-[15rem] lg:pt-12">
        <div className="flex flex-col items-center gap-2 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-text-primary lg:text-[2.5rem] lg:leading-[2.9rem]">
            {title}
          </h1>
          {lead && <p className="text-base text-text-secondary">{lead}</p>}
        </div>
        {children}
        {points.length > 0 && (
          <ul className="flex flex-col gap-2.5 pt-2 text-sm text-text-secondary">
            {points.map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <Check />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="pointer-events-none absolute bottom-10 left-4 flex items-end gap-3 sm:left-10 lg:bottom-12 lg:left-16">
        <FoldFigure pose={pose} height={320} eager className="relative !h-28 !w-auto lg:!h-44" />
        <p className="mb-28 hidden max-w-[16rem] rounded-2xl rounded-bl-sm bg-[var(--scene-bubble)] px-4 py-3 text-sm font-medium text-[var(--scene-bubble-text)] shadow-sm xl:block">
          {line}
        </p>
      </div>

      <p className="absolute inset-x-0 bottom-3 px-6 text-center text-xs text-[var(--scene-ground-text)]">
        © OneLedger {new Date().getFullYear()}, by {COMPANY_NAME}
      </p>
    </div>
  );
}

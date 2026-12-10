import type { ReactNode } from "react";
import { FoldFigure } from "../brand/FoldFigure";
import { OneLedgerLogo } from "../brand/OneLedgerLogo";
import type { FoldPose } from "../../lib/brand/fold";
import { LedgerStrokes } from "./LedgerStrokes";
import { COMPANY_NAME } from "../../shared/company";

// The "split stage" every signed-out screen shares: the form on the left, and on
// the right a Steady olive stage where Fold says, by pose and one line, what this
// particular step is. On a phone the stage becomes a short band above the form.

/** The primary button here is olive, not the app's amber action colour. */
export const AUTH_BUTTON =
  "flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-brand-olive px-4 text-base font-semibold text-white hover:opacity-95 active:scale-[0.99] disabled:opacity-50 disabled:active:scale-100";
export const AUTH_INPUT =
  "min-h-[3.25rem] w-full rounded-xl border border-border-strong bg-surface px-3.5 text-[0.9375rem] text-text-primary focus:border-accent";
export const AUTH_LABEL = "text-sm font-semibold text-text-primary";
export const AUTH_LINK = "font-semibold text-accent underline underline-offset-4";

function Check() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-brand-lime" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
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
  /** The one sentence on the stage. */
  line: string;
  points?: string[];
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <div className="order-2 flex min-w-0 flex-1 flex-col bg-surface px-6 pb-8 pt-6 lg:order-1 lg:py-10">
        <div className="mx-auto hidden w-full max-w-[26rem] lg:block">
          <OneLedgerLogo height={34} />
        </div>
        <div className="mx-auto flex w-full max-w-[26rem] flex-col gap-5 lg:my-auto lg:py-10">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-semibold tracking-tight text-text-primary lg:text-[2.5rem] lg:leading-[2.9rem]">
              {title}
            </h1>
            {lead && <p className="text-base text-text-secondary">{lead}</p>}
          </div>
          {children}
          {points.length > 0 && (
            <ul className="flex flex-col gap-2 pt-2 text-sm text-text-secondary lg:hidden">
              {points.map((point) => <li key={point}>• {point}</li>)}
            </ul>
          )}
        </div>
        <p className="mx-auto mt-8 w-full max-w-[26rem] text-xs text-text-muted lg:mt-0">
          © OneLedger {new Date().getFullYear()}, by {COMPANY_NAME}
        </p>
      </div>

      <div className="relative order-1 flex h-56 flex-col items-center justify-end overflow-hidden bg-brand-olive lg:order-2 lg:h-auto lg:flex-1 lg:justify-center lg:gap-7 lg:px-10 lg:py-16">
        <LedgerStrokes corner="top-right" />
        <LedgerStrokes corner="bottom-left" />
        <div className="absolute left-6 top-6 lg:hidden">
          <OneLedgerLogo theme="reverse" height={26} />
        </div>
        <FoldFigure
          pose={pose}
          height={320}
          eager
          className={`relative !h-40 !w-auto ${points.length > 0 ? "lg:!h-64" : "lg:!h-80"}`}
        />
        <div className="relative hidden max-w-[26rem] flex-col items-center gap-5 lg:flex">
          <p className="text-center text-[1.625rem] font-medium leading-9 tracking-tight text-background">
            {line}
          </p>
          {points.length > 0 && (
            <ul className="flex flex-col gap-3 text-[0.9375rem] text-background">
              {points.map((point) => (
                <li key={point} className="flex items-start gap-2.5">
                  <Check />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

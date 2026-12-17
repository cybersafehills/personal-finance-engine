"use client";

import { useState } from "react";

import { APP_EXPERIENCE_COPY } from "../../shared/app-experience";

const COPY = APP_EXPERIENCE_COPY.payPrompt;

/**
 * A tiny phone that shows the difference between the two experiences: it
 * starts on Classic (the dashboard), turns into Express (Pay first), back, and
 * settles on Express, in under 5 seconds, with a Replay control. Pure CSS
 * (globals.css, exp-morph-*), drawn from the app's colour tokens, so it follows
 * light and dark mode and needs no video file. With reduced motion it is a
 * still, side-by-side picture of both. One accessible label describes it; the
 * card's text says the same in words.
 */
export function ExperienceMorph() {
  const [run, setRun] = useState(0);
  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      {/* Animated (motion allowed). */}
      <div role="img" aria-label={COPY.animationLabel} className="flex flex-col items-center gap-1 motion-reduce:hidden">
        <Phone>
          <div key={`c${run}`} className="exp-morph-classic absolute inset-0"><ClassicScreen /></div>
          <div key={`e${run}`} className="exp-morph-express absolute inset-0"><ExpressScreen /></div>
        </Phone>
        <span aria-hidden="true" className="relative h-4 w-16 text-center text-[11px]">
          <span key={`cl${run}`} className="exp-morph-classic absolute inset-0 text-text-secondary">{COPY.classic}</span>
          <span key={`el${run}`} className="exp-morph-express absolute inset-0 font-medium text-accent">{COPY.express}</span>
        </span>
      </div>
      <button
        type="button"
        onClick={() => setRun((n) => n + 1)}
        className="min-h-6 text-[11px] font-medium text-accent underline motion-reduce:hidden"
      >
        Replay
      </button>
      {/* Still (reduced motion). */}
      <div role="img" aria-label={COPY.animationLabel} className="hidden gap-2 motion-reduce:flex">
        <figure className="flex flex-col items-center gap-1">
          <Phone><ClassicScreen /></Phone>
          <figcaption aria-hidden="true" className="text-[11px] text-text-secondary">{COPY.classic}</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-1">
          <Phone><ExpressScreen /></Phone>
          <figcaption aria-hidden="true" className="text-[11px] text-text-secondary">{COPY.express}</figcaption>
        </figure>
      </div>
    </div>
  );
}

function Phone({ children }: { children: React.ReactNode }) {
  return (
    <span aria-hidden="true" className="relative block h-24 w-16 overflow-hidden rounded-xl border-2 border-border-subtle bg-background">
      {children}
    </span>
  );
}

const bar = (w: string, tone = "bg-border-subtle") => <span className={`block h-1 rounded-full ${tone}`} style={{ width: w }} />;

/** The dashboard: a balance, a small chart, recent activity. */
function ClassicScreen() {
  return (
    <span className="flex h-full flex-col gap-1 p-1.5">
      {bar("45%")}
      <span className="block h-5 w-full rounded bg-accent" />
      <span className="flex h-5 items-end gap-0.5">
        {[10, 16, 8, 20, 13].map((h, i) => (
          <span key={i} className="block flex-1 rounded-sm bg-border-subtle" style={{ height: h }} />
        ))}
      </span>
      {bar("90%")}
      {bar("70%")}
    </span>
  );
}

/** Pay first: the payment actions, people you pay, then recent payments. */
function ExpressScreen() {
  return (
    <span className="flex h-full flex-col gap-1 p-1.5">
      {bar("30%")}
      <span className="grid grid-cols-3 gap-0.5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={`block aspect-square rounded-sm ${i === 0 ? "bg-accent" : "bg-border-subtle"}`} />
        ))}
      </span>
      <span className="flex gap-1">
        {[0, 1, 2].map((i) => <span key={i} className="block h-2 w-2 rounded-full bg-border-subtle" />)}
      </span>
      {bar("80%")}
    </span>
  );
}

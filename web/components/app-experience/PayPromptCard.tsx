"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { APP_EXPERIENCE_COPY } from "../../shared/app-experience";
import { answerPayPrompt, offerPayPrompt, saveAppExperience } from "../../app/settings/appearance/experience-actions";
import { GuideClip } from "../guides/GuideClip";
import type { GuideClipMeta } from "../../lib/guides/clip";
import payClip from "../../public/guides/app-experience-pay/clip.json";

const COPY = APP_EXPERIENCE_COPY.payPrompt;
const PAY_CLIP: GuideClipMeta = payClip;

type Phase = "hidden" | "ask" | "tried" | "switchedBack";

/**
 * "Want OneLedger to open on Pay?" at the top of the Pay launcher, now and then
 * (the server decides with payPromptEligible: at most once a week, for one
 * month, never after No thanks or Try it, never to someone who already chose).
 * It never blocks the launcher: every action below stays usable.
 *  - Try it: Express on all their devices, with "Switch back to Classic".
 *  - Close: until the next weekly slot.
 *  - No thanks: never again, on every device.
 */
export function PayPromptCard() {
  const [phase, setPhase] = useState<Phase>("hidden");
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    let live = true;
    void offerPayPrompt().then((r) => {
      if (live && r.show) setPhase("ask");
    });
    return () => {
      live = false;
    };
  }, []);

  if (phase === "hidden") return null;

  const save = (value: "express" | "classic", next: Phase) =>
    start(async () => {
      setError(false);
      const result = await saveAppExperience(value, "account");
      if (!result.ok) return setError(true);
      setPhase(next);
      if (value === "express") void answerPayPrompt("completed");
    });
  const close = () => {
    if (phase === "ask") void answerPayPrompt("deferred");
    setPhase("hidden");
  };
  const noThanks = () => {
    void answerPayPrompt("dismissed");
    setPhase("hidden");
  };

  return (
    <section
      aria-labelledby="pay-prompt-title"
      className="mb-3 flex flex-col gap-3 rounded-card border border-border-subtle bg-background p-4"
    >
      {phase === "ask" ? (
        <>
          <div className="flex items-start gap-4">
            <GuideClip meta={PAY_CLIP} label={COPY.clipLabel} />
            <div className="flex min-w-0 flex-col gap-1">
              <h3 id="pay-prompt-title" className="text-sm font-semibold text-text-primary">{COPY.title}</h3>
              <p className="text-sm text-text-muted">{COPY.body}</p>
            </div>
          </div>
          {error ? <p role="alert" className="text-sm text-attention">{COPY.error}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => save("express", "tried")}
              className="inline-flex min-h-11 items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-foreground disabled:opacity-60"
            >
              {COPY.tryIt}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={close}
              className="inline-flex min-h-11 items-center rounded-control border border-border-subtle px-4 text-sm font-medium text-text-primary"
            >
              {COPY.close}
            </button>
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={noThanks}
            className="min-h-11 self-start text-xs text-text-muted underline"
          >
            {COPY.noThanks}
          </button>
        </>
      ) : (
        <div role="status" aria-live="polite" className="flex flex-col gap-2">
          <h3 id="pay-prompt-title" className="sr-only">{COPY.title}</h3>
          <p className="text-sm text-text-primary">{phase === "tried" ? COPY.tried : COPY.switchedBack}</p>
          {error ? <p role="alert" className="text-sm text-attention">{COPY.error}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            {phase === "tried" ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => save("classic", "switchedBack")}
                className="inline-flex min-h-11 items-center rounded-control border border-border-subtle px-4 text-sm font-medium text-text-primary"
              >
                {COPY.switchBack}
              </button>
            ) : null}
            <button
              type="button"
              disabled={pending}
              onClick={close}
              className="inline-flex min-h-11 items-center px-2 text-sm font-medium text-accent"
            >
              {COPY.close}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

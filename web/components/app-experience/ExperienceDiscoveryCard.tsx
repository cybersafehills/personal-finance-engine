"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { APP_EXPERIENCE_COPY as COPY, type DiscoverySurface } from "../../shared/app-experience";
import { recordExperienceDiscovery } from "../../app/settings/appearance/experience-actions";

/**
 * The App Experience introduction as an inline, dismissible card (never a
 * modal over a task). The server decides eligibility (shared policy in
 * shared/app-experience.ts); this records "presented" once and the answer.
 */
export function ExperienceDiscoveryCard({ surface }: { surface: DiscoverySurface }) {
  const [open, setOpen] = useState(true);
  const recorded = useRef(false);
  useEffect(() => {
    if (recorded.current) return;
    recorded.current = true;
    void recordExperienceDiscovery("presented");
  }, []);
  if (!open) return null;

  const copy = surface === "announcement" ? COPY.announcement : COPY.settingsCard;
  const answer = (event: "deferred" | "dismissed") => {
    setOpen(false);
    void recordExperienceDiscovery(event);
  };

  return (
    <section aria-labelledby={`ax-${surface}`} className="mb-4 flex flex-col gap-2 rounded-card border border-border-subtle bg-surface p-4">
      <div className="flex items-start gap-2">
        <h2 id={`ax-${surface}`} className="flex-1 text-sm font-semibold text-text-primary">{copy.title}</h2>
        <button type="button" aria-label="Dismiss" onClick={() => answer("dismissed")} className="-m-2 min-h-11 min-w-11 p-2 text-text-muted">
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <p className="text-sm text-text-muted">{copy.body}</p>
      <div className="flex flex-wrap gap-3">
        <Link
          href="/settings/appearance#app-experience"
          onClick={() => { setOpen(false); void recordExperienceDiscovery("dismissed"); }}
          className="inline-flex min-h-11 items-center rounded-control bg-accent px-4 text-sm font-medium text-accent-foreground"
        >
          {surface === "announcement" ? COPY.announcement.primary : COPY.settingsCard.action}
        </Link>
        {surface === "announcement" ? (
          <button type="button" onClick={() => answer("deferred")} className="min-h-11 px-2 text-sm font-medium text-accent">
            {COPY.announcement.secondary}
          </button>
        ) : null}
      </div>
    </section>
  );
}

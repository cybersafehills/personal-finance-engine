"use client";

import { useEffect, useState } from "react";
import { EXPIRE_SIGNIN_GREETING } from "../../lib/brand/signin-greeting";
import { FoldFigure } from "./FoldFigure";

// Markers already shown in this tab, so a cached Home render (Back, soft
// navigation) cannot greet twice.
const shown = new Set<string>();

/**
 * "Welcome back" once, on Home, straight after an explicit sign-in. The server
 * renders it with the page (so nothing shifts); mounting spends the cookie. It
 * is ordinary content: nothing waits for it, and it can be dismissed.
 */
export function SignInGreeting({ token, show }: { token: string | null; show: boolean }) {
  // Captured once: a later refresh of Home must not remove what is on screen.
  const [initial] = useState(() => (show && token && !shown.has(token) ? token : null));
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Spend the marker even when something more important took its place.
    if (token) document.cookie = EXPIRE_SIGNIN_GREETING;
    return () => {
      if (initial) shown.add(initial);
    };
  }, [token, initial]);

  if (!initial || dismissed) return null;

  return (
    <section
      aria-label="Welcome back"
      className="flex items-center gap-3 rounded-card border border-border-subtle bg-surface py-2 pl-3 pr-2"
    >
      <FoldFigure pose="welcome" height={72} enter />
      <p className="min-w-0 flex-1 text-sm font-medium text-text-primary">
        Welcome back. Here&apos;s your overview.
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss welcome"
        className="min-h-11 min-w-11 rounded-control text-text-muted hover:text-text-primary"
      >
        <span aria-hidden="true">✕</span>
      </button>
    </section>
  );
}

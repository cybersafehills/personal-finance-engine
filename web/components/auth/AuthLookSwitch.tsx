"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { lookAt, type AuthLook } from "../../lib/auth-look";

// The sun/moon button on the signed-out screens. The clock sets the look
// (lib/auth-look.ts); a tap flips it until the clock's own look next changes,
// like the phone app. Nothing is saved. It writes `data-look` on the
// surrounding scene, which every colour of the screen follows (globals.css).

let override: AuthLook | null = null;
let overrideFor: AuthLook | null = null; // the clock's look when the tap was made

function currentLook(now: Date): AuthLook {
  const clock = lookAt(now);
  if (override && overrideFor === clock) return override;
  override = null;
  overrideFor = null;
  return clock;
}

function Moon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}

function Sun() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function AuthLookSwitch() {
  const ref = useRef<HTMLButtonElement>(null);
  // Starts as Night on the server; corrected before paint below.
  const [look, setLook] = useState<AuthLook>("night");

  useLayoutEffect(() => {
    const scene = ref.current?.closest<HTMLElement>(".auth-scene");
    const apply = () => {
      const next = currentLook(new Date());
      scene?.setAttribute("data-look", next);
      setLook(next);
    };
    apply();
    const timer = window.setInterval(apply, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const night = look === "night";
  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={night}
      aria-label="Night look"
      title={night ? "Show the day look" : "Show the night look"}
      onClick={() => {
        const now = new Date();
        const next: AuthLook = night ? "day" : "night";
        const clock = lookAt(now);
        override = next === clock ? null : next;
        overrideFor = override ? clock : null;
        ref.current?.closest<HTMLElement>(".auth-scene")?.setAttribute("data-look", next);
        setLook(next);
      }}
      className="flex h-11 w-11 items-center justify-center rounded-full text-text-primary hover:bg-text-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {/* Both drawn; the scene's data-look shows one, so the first paint is already right. */}
      <span className="auth-when-night"><Moon /></span>
      <span className="auth-when-day"><Sun /></span>
    </button>
  );
}

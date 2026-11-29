"use client";

import { useEffect, useRef, useState } from "react";
import { isBrandMotionEnabled } from "../../lib/brand/flags";
import { SteadyMark } from "./SteadyMark";

/**
 * OneLedger branded app-opening screen.
 *
 * WHERE IT IS INTEGRATED
 *   Rendered once as the first child of <body> in app/layout.tsx, above
 *   <AppShell>. The root layout (and this component instance) persist
 *   across every internal route change, so the splash mounts a single
 *   time per real document load and never replays on client navigation,
 *   router.refresh() (LiveDataSync), modal opens, or RSC re-renders.
 *
 * WHAT DETERMINES READINESS
 *   The splash is painted from the moment the HTML arrives (its CSS is
 *   inlined in <head> as SPLASH_CRITICAL_CSS), so it covers the network /
 *   iOS-PWA-launch phase. The route behind it is server-rendered, so the
 *   app is ready as soon as it hydrates: the splash leaves THEN, with a
 *   short fade. There is no minimum showing time and the logo animation
 *   never holds anything back - if hydration wins, the mark snaps to its
 *   finished frame while fading. Nothing here makes an auth, routing or
 *   data decision (web/proxy.ts has already chosen the route).
 *
 * LOGO
 *   The Steady mark is inline SVG (components/brand/SteadyMark.tsx), so it
 *   paints with the splash and needs no request. Its resting state is the
 *   finished mark; the hidden/offset start states exist only inside the
 *   keyframes, so if animation is off, unsupported or interrupted the whole
 *   mark is what shows. Total assembly: 640ms.
 *
 * REDUCED MOTION
 *   prefers-reduced-motion: reduce => the finished mark, no assembly and an
 *   instant exit. It is a CSS media query, so changing the setting while
 *   the page is open applies immediately.
 *
 * ROLLBACK
 *   NEXT_PUBLIC_BRAND_MOTION_ENABLED=false shows the static mark.
 *
 * KILL SWITCH
 *   `disabled` (from the `oneledger_splash_off=1` cookie, read in
 *   app/layout.tsx) removes the splash entirely - no overlay markup is
 *   server-rendered. The e2e suite sets this cookie globally so existing
 *   specs are unaffected; e2e/brand-splash.spec.ts clears it to exercise
 *   the real thing.
 */

/** The fade out once the app is interactive (pointer events already pass). */
const EXIT_MS = 180;

/**
 * Critical CSS for the opening screen, inlined into <head> by
 * app/layout.tsx. It MUST be fully self-contained: no dependency on the
 * app's Tailwind/token stylesheet, which loads as a separate
 * render-blocking <link> and can arrive after the splash markup. Colours
 * here are literal.
 */
export const SPLASH_CRITICAL_CSS = `
.oneledger-splash{position:fixed;inset:0;z-index:100;display:flex;
align-items:center;justify-content:center;background:#ffffff;
min-height:100vh;min-height:100dvh;
padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
opacity:1}
.oneledger-splash.is-exiting{opacity:0;pointer-events:none;
transition:opacity 180ms cubic-bezier(0.4,0,0.2,1)}
.oneledger-splash__logo{width:clamp(112px,20vw,176px);aspect-ratio:236/138}
.oneledger-splash__logo svg{display:block;width:100%;height:100%}
.steady--animated .steady-cradle,.steady--animated .steady-seam{animation:steady-cradle 300ms cubic-bezier(0.22,1,0.36,1) backwards}
.steady--animated .steady-insert{animation:steady-insert 340ms cubic-bezier(0.22,1,0.36,1) 140ms backwards}
.steady--animated .steady-l{animation:steady-l 340ms cubic-bezier(0.22,1,0.36,1) 300ms backwards}
@keyframes steady-cradle{from{opacity:0.35}}
@keyframes steady-insert{from{opacity:0;transform:translateY(-12px)}}
@keyframes steady-l{from{opacity:0;transform:translateX(10px)}}
.oneledger-splash.is-exiting .steady path{animation:none}
@media (prefers-reduced-motion:reduce){
.steady--animated path{animation:none!important}
.oneledger-splash.is-exiting{transition-duration:0.01ms}}
`;

/**
 * Module scope: survives React re-renders, React 19 Strict Mode's
 * double-invoked mount, and router.refresh()/RSC re-renders within one
 * page load; recreated only on a genuine full document load. Makes any
 * later (re)mount in the same document render nothing.
 */
let finished = false;

type SplashState = "opening" | "exiting" | "complete";

export function BrandSplashScreen({ disabled = false }: { disabled?: boolean }) {
  const [state, setState] = useState<SplashState>(() =>
    disabled || finished ? "complete" : "opening",
  );
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    // When `disabled` (kill switch) or `finished` (already played earlier
    // in this document's life), the lazy initializer above has already
    // put us in "complete" and we render nothing - nothing to schedule.
    if (disabled || finished) {
      finished = true;
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const exitMs = prefersReduced ? 0 : EXIT_MS;

    const armed = timers.current;
    const push = (fn: () => void, ms: number) => {
      armed.push(setTimeout(fn, ms));
    };

    // This effect runs at hydration, which is when the server-rendered
    // route behind the overlay is usable. Leave on the next task.
    push(() => {
      setState((s) => (s === "opening" ? "exiting" : s));
      push(() => {
        finished = true;
        setState("complete");
      }, exitMs);
    }, 0);

    return () => {
      armed.forEach(clearTimeout);
      armed.length = 0;
    };
  }, [disabled]);

  if (state === "complete") return null;

  return (
    <div
      className={`oneledger-splash${state === "exiting" ? " is-exiting" : ""}`}
      data-state={state}
      // Decorative startup chrome: the meaningful loading/skeleton/error
      // UI lives on the route underneath. Nothing here is focusable, so
      // focus is neither trapped nor moved, and the node is fully removed
      // from the DOM once `state === "complete"`.
      aria-hidden="true"
      role="presentation"
    >
      <div className="oneledger-splash__logo">
        <SteadyMark animated={isBrandMotionEnabled()} />
      </div>
    </div>
  );
}

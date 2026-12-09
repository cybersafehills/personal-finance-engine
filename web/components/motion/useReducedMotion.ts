"use client";

import { useSyncExternalStore } from "react";

// Live `prefers-reduced-motion: reduce`. Server and first client render
// report false so hydration matches; the OS setting wins afterwards. CSS in
// globals.css already collapses transitions/animations; this hook is for
// JS-driven motion (ticker, hold fill) that CSS alone cannot gate.
const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(cb: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

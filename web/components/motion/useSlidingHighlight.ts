"use client";

import { useLayoutEffect, useRef } from "react";
import { curve, duration } from "../../lib/motion/tokens";
import { useReducedMotion } from "./useReducedMotion";

// Slides the selected-tab highlight from the old tab to the new one. The tabs
// keep their own selected background: the overlay pill exists only while it
// moves, so a page at rest (and one without JavaScript) looks exactly the same
// as before. Decorative only - aria-current carries the state.
//
// `active` is the key of the selected tab; mark each tab with data-tab={key}.
export function useSlidingHighlight(active: string | null) {
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const previous = useRef<string | null>(active);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = active;
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!nav || !pill || reduced || !from || !active || from === active) return;

    const tab = (key: string) =>
      nav.querySelector<HTMLElement>(`[data-tab="${CSS.escape(key)}"]`);
    const oldTab = tab(from);
    const newTab = tab(active);
    // Hidden below lg, where the phone bar is used instead.
    if (!oldTab || !newTab || newTab.offsetParent === null) return;

    const box = nav.getBoundingClientRect();
    const frame = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return {
        left: `${r.left - box.left}px`,
        top: `${r.top - box.top}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
        opacity: 1,
      };
    };
    const timing = { duration: duration.standard, easing: curve.emphasized };
    const slide = pill.animate([frame(oldTab), frame(newTab)], timing);
    const clear = { backgroundColor: "transparent" };
    const hide = newTab.animate([clear, clear], timing);
    return () => {
      slide.cancel();
      hide.cancel();
    };
  }, [active, reduced]);

  return { navRef, pillRef };
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { duration } from "../../lib/motion/tokens";
import { useReducedMotion } from "./useReducedMotion";

// Lets a pop-up play its short exit (`data-closing` on .sheet-root, see
// globals.css) before the owner unmounts it. Closes at once under reduced
// motion. A second request while closing is ignored, and unmounting for any
// other reason (Back button, navigation) cancels the pending call, so onClose
// never fires twice.
export function useSheetClose(onClose: () => void) {
  const reduced = useReducedMotion();
  const [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(onClose);

  useEffect(() => {
    latest.current = onClose;
  }, [onClose]);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    },
    [],
  );

  const requestClose = useCallback(() => {
    if (timer.current !== null) return;
    if (reduced) {
      latest.current();
      return;
    }
    setClosing(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      latest.current();
    }, duration.fast);
  }, [reduced]);

  return { closing, requestClose };
}

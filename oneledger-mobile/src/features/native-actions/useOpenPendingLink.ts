import { router, usePathname, type Href } from "expo-router";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { isTabPath } from "@/components/shell/useChromeScroll";
import { pendingNativeAction, subscribeNativeActions, takePendingNativeAction } from "./routes";

/** Sheets and modals. A page must take their place: it can't open on top of one. */
const SHEETS = ["/pay-sheet", "/connect"];

/**
 * Opens a page from outside the app (a link, shortcut or widget) with the way back kept.
 *
 * The page goes on top of what is already open, and Home is under everything, so Back always
 * leads there. A tab is the exception: it closes the pages above it and shows the bar at the bottom.
 */
export function openLinkTarget(target: string, currentPath: string): void {
  const path = target.split("?", 1)[0].replace(/^\/\(tabs\)/, "") || "/";
  if (isTabPath(path) || SHEETS.includes(currentPath)) router.dismissTo(target as Href);
  else router.navigate(target as Href);
}

/** Opens the waiting link once the person is signed in, set up and unlocked. */
export function useOpenPendingLink(ready: boolean): void {
  const pending = useSyncExternalStore(subscribeNativeActions, pendingNativeAction, () => null);
  const path = usePathname();
  const pathRef = useRef(path);
  useEffect(() => { pathRef.current = path; }, [path]);
  useEffect(() => {
    if (!ready) return;
    const target = takePendingNativeAction();
    if (target) openLinkTarget(target, pathRef.current);
  }, [ready, pending]);
}

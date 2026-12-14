import { useContext } from "react";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

import { useNavigationChrome } from "./NavigationChromeContext";

/** The dock pill (64) plus the 8 above it. */
export const DOCK_BODY = 72;
/** Space between the dock and the screen's bottom edge: it sits just above the home indicator, never lower than 12. */
export const dockBottomGap = (bottomInset: number) => Math.max(bottomInset - 12, 12);
/** The Pay button grows by this much while it sits in the middle of the dock. */
export const PAY_CENTRE_SCALE = 56 / 48;

/**
 * Extra bottom padding a tab screen's scrolling content needs so its last item can scroll
 * clear of the floating dock. The dock never reserves layout space: content scrolls behind
 * and is seen through the glass. Zero off the tabs.
 */
export function useDockClearance(): number {
  const { onTabs } = useNavigationChrome();
  // The context (not the hook) so a screen rendered without a provider still works.
  const insets = useContext(SafeAreaInsetsContext);
  return onTabs ? DOCK_BODY + dockBottomGap(insets?.bottom ?? 0) + 12 : 0;
}

/**
 * Extra space under a pinned footer so its button sits above the floating Pay
 * button (bottom at gap + 28, 48 tall, 8 to spare). Zero when it isn't showing.
 */
export function usePayFooterClearance(): number {
  const { payFloating } = useNavigationChrome();
  const insets = useContext(SafeAreaInsetsContext);
  if (!payFloating) return 0;
  const bottom = insets?.bottom ?? 0;
  return Math.max(dockBottomGap(bottom) + 28 + 48 + 8 - bottom, 0);
}

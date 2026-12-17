import { deliverShortcutReturn, shortcutOutcome } from "@/features/ios-shortcuts/shortcut-return";
import { pendingNativeAction, receiveNativeAction } from "@/features/native-actions/routes";

/**
 * Where the router goes when a link opens the app. A page is never opened from here: the router
 * would show it with nothing behind it, so no way back. Home opens (or stays), and
 * useOpenPendingLink puts the page on top.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const outcome = shortcutOutcome(path);
  // Setup is open and waiting: tell it, and navigate nowhere.
  if (outcome && deliverShortcutReturn(outcome)) return null;
  const target = receiveNativeAction(outcome ? "/shortcuts" : path);
  if (!pendingNativeAction()) return target;
  return initial ? "/" : null;
}

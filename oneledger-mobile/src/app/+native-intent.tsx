import { deliverShortcutReturn, shortcutOutcome } from "@/features/ios-shortcuts/shortcut-return";
import { receiveNativeAction } from "@/features/native-actions/routes";

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  const outcome = shortcutOutcome(path);
  if (outcome) {
    // Setup is open and waiting: tell it, and navigate nowhere.
    if (deliverShortcutReturn(outcome)) return null;
    return receiveNativeAction("/shortcuts");
  }
  return receiveNativeAction(path);
}

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { deviceStore } from "@/lib/device-store";

import { closeWidget, widgetAvailable } from "./native";

// The choice is kept on this phone for one person in one Space, and starts off.
const choices = new Map<string, boolean>();
const listeners = new Set<() => void>();
const storageKey = (scope: string) => `oneledger.budget-widget.${scope}`;
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function choose(scope: string, on: boolean) {
  choices.set(scope, on);
  listeners.forEach((listener) => listener());
}

export function resetBudgetWidgetChoicesForTests() { choices.clear(); }

/** `on` is null while the choice is being read. `scope` names the person and Space it belongs to. */
export function useBudgetWidget() {
  const userId = useSessionUserId();
  const { activeId } = useActiveSpace();
  const available = widgetAvailable();
  const scope = available && userId && activeId ? `${userId}.${activeId}` : null;
  const on = useSyncExternalStore(subscribe, () => (scope ? choices.get(scope) ?? null : null));

  useEffect(() => {
    if (!scope || choices.has(scope)) return;
    // A choice that cannot be read counts as off.
    deviceStore.get(storageKey(scope)).catch(() => null).then((saved) => { if (!choices.has(scope)) choose(scope, saved === "on"); });
  }, [scope]);

  const setOn = useCallback(async (next: boolean) => {
    if (!scope) return;
    // Off takes effect at once, whatever happens to the saved choice.
    if (!next) { closeWidget(); choose(scope, false); }
    if (next) await deviceStore.set(storageKey(scope), "on");
    else await deviceStore.remove(storageKey(scope));
    if (next) choose(scope, true);
  }, [scope]);

  return { available, scope, on, setOn };
}

/** Also covers a session that ended without passing through Sign out. */
export function useClosedWidgetWhenSignedOut(signedOut: boolean) {
  useEffect(() => { if (signedOut) closeWidget(); }, [signedOut]);
}

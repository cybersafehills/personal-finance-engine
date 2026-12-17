import { useEffect } from "react";
import { AppState } from "react-native";

import { createAppleStore, nativeStore, type AppleStore } from "./apple-store";
import { connectBillingProvider } from "./billing";

let store: AppleStore | null | undefined;
function appleStore(): AppleStore | null {
  if (store === undefined) { const native = nativeStore(); store = native ? createAppleStore(native) : null; }
  return store;
}

/**
 * Connects the App Store for the signed-in person. Mounted per user, so signing in to another
 * account asks the server again and re-sends anything that account is owed. Renders nothing.
 */
export function AppleStoreSession() {
  useEffect(() => {
    const s = appleStore();
    if (!s) return;
    connectBillingProvider(s);
    const listener = nativeStore()!.addListener("onTransaction", t => { void s.onTransaction(t); });
    const wake = () => { void s.refresh(); void s.processUnfinished(); };
    wake();
    const state = AppState.addEventListener("change", next => { if (next === "active") wake(); });
    return () => { listener.remove(); state.remove(); connectBillingProvider(null); };
  }, []);
  return null;
}

import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { supabase } from "@/api/supabase";
import { refreshAppContent } from "@/features/app-content/refresh";
import { useSession } from "@/features/auth/SessionProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { notifyDataChanged } from "@/offline/runtime";
import { useOffline } from "@/offline/offline-context";

import { startLiveUpdates } from "./live-updates";

/**
 * Keeps the whole signed-in app current: when the server reports a change in
 * the active Space (a message the phone just forwarded, an edit on the web,
 * another device), the local copy is brought up to date and every screen
 * loads its data again. Draws nothing.
 */
export function LiveUpdates() {
  const { session } = useSession();
  const { activeId } = useActiveSpace();
  const { syncAfterChange } = useOffline();
  // A phone drops its connection while the app is in the background, so a
  // new one is opened every time the app comes back.
  const [foregrounds, setForegrounds] = useState(0);
  const signedIn = !!session;

  useEffect(() => {
    let away = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") away = true;
      else if (state === "active" && away) {
        away = false;
        setForegrounds((n) => n + 1);
      }
    });
    return () => subscription.remove();
  }, []);

  // Fees, codes and services published in the platform console, each time the app opens.
  useEffect(() => {
    if (signedIn) void refreshAppContent();
  }, [signedIn, foregrounds]);

  useEffect(() => {
    if (!supabase || !signedIn || !activeId) return;
    return startLiveUpdates({
      client: supabase,
      workspaceId: activeId,
      onChange: (why) => {
        // Pull the change into the on-device copy, then tell every screen. The
        // second step also covers builds where that copy is unavailable.
        void syncAfterChange(why === "check").catch(() => undefined).finally(notifyDataChanged);
      },
    });
  }, [signedIn, activeId, syncAfterChange, foregrounds]);

  return null;
}

import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { useSession } from "@/features/auth/SessionProvider";
import { deviceStore } from "@/lib/device-store";

const shownKey = (userId: string, id: string) => `ol.banner.v1.${userId}.${id}.shown-ms`;

/**
 * Closes a banner once it has really been on screen for `limitMs`. Time counts only while
 * `visible` is true and the app is open, and carries over to the next visit, so a banner that
 * was covered or on another tab still gets its full time.
 */
export function useShownFor(id: string, limitMs: number, visible: boolean, onEnd: () => void): void {
  const userId = useSession()?.session?.user?.id ?? "signed-out";
  const key = shownKey(userId, id);
  const [active, setActive] = useState(AppState.currentState !== "background");
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; });
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => app.remove();
  }, []);
  useEffect(() => {
    if (!visible || !active) return;
    let stopped = false;
    let before = 0;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => Number(await deviceStore.get(key));
    void read().catch(() => 0).then((ms) => {
      if (stopped) return;
      before = Number.isFinite(ms) && ms > 0 ? ms : 0;
      timer = setTimeout(() => end.current(), Math.max(0, limitMs - before - (Date.now() - started)));
    });
    return () => {
      stopped = true;
      if (!timer) return;
      clearTimeout(timer);
      const write = async () => deviceStore.set(key, String(before + Date.now() - started));
      void write().catch(() => {});
    };
  }, [visible, active, key, limitMs]);
}

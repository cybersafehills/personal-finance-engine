"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "./ui/Icon";

// Re-runs the page's server queries on an interval so a dashboard left open
// stays current. Pauses while the tab is hidden and refreshes the moment it
// becomes visible again. It never polls faster than 15 s.
export function LiveRefresh({ everySeconds = 60 }: { everySeconds?: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [paused, setPaused] = useState(false);
  const last = useRef(0);
  const interval = Math.max(15, everySeconds) * 1000;

  const refresh = useCallback(() => {
    last.current = Date.now();
    start(() => {
      router.refresh();
      setUpdatedAt(new Date());
    });
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- stamp the initial render time on the client only
    setUpdatedAt(new Date());
    last.current = Date.now();
  }, []);

  useEffect(() => {
    if (paused) return;
    const tick = () => {
      if (document.visibilityState === "visible" && Date.now() - last.current >= interval) refresh();
    };
    const id = window.setInterval(tick, 5000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [interval, paused, refresh]);

  const time = updatedAt
    ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kigali", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(updatedAt)
    : "—";

  return (
    <div className="flex items-center gap-2 text-xs text-text-3" role="status" aria-live="polite">
      <span className={`h-1.5 w-1.5 rounded-full ${paused ? "bg-text-3" : "bg-positive"} ${pending ? "animate-pulse" : ""}`} aria-hidden />
      <span>{paused ? "Auto-refresh paused" : `Live · updated ${time}`}</span>
      <button type="button" onClick={refresh} disabled={pending} className="rounded-control border border-border px-2 py-1 font-medium text-text-2 hover:bg-surface-muted disabled:opacity-60" aria-label="Refresh now">
        <Icon name="repeat" size={12} />
      </button>
      <button type="button" onClick={() => setPaused((p) => !p)} className="rounded-control px-1.5 py-1 font-medium text-accent hover:underline" aria-pressed={paused}>
        {paused ? "Resume" : "Pause"}
      </button>
    </div>
  );
}

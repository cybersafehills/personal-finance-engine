import { usePathname } from "expo-router";
import { useEffect, useState } from "react";

import { useGuides } from "@/features/guides/context";
import { usePromptTurn } from "@/features/prompts/prompt-queue";
import { deviceStore } from "@/lib/device-store";

// The one-time tip on More that says the theme button also switches the app's style. Shown
// once per person on this phone, the first time they open More, and never to someone who has
// already used the hold. It takes its turn with everything else that opens by itself.

export const themeTipKey = (userId: string) => `ol.theme-tip.v1.${userId}`;

/** Remember that this person knows about the hold. */
export function rememberThemeTip(userId: string): void {
  void Promise.resolve(deviceStore.set(themeTipKey(userId), "seen")).catch(() => {});
}

const PAGE = "/more";

export function useThemeTip(userId: string): { open: boolean; close(): void } {
  const onMore = usePathname() === PAGE;
  const guideRunning = Boolean(useGuides()?.active);
  const [known, setKnown] = useState<"loading" | "new" | "seen">("loading");
  useEffect(() => {
    let live = true;
    // Unreadable storage counts as seen: better no tip than one on every visit.
    Promise.resolve(deviceStore.get(themeTipKey(userId))).then(
      (value) => { if (live) setKnown(value ? "seen" : "new"); },
      () => { if (live) setKnown("seen"); },
    );
    return () => { live = false; };
  }, [userId]);

  const here = onMore && !guideRunning;
  const open = usePromptTurn("theme-tip", !here || known === "seen" ? "idle" : known === "loading" ? "deciding" : "waiting");
  // Counted once it is on screen, so closing the app never brings it back.
  useEffect(() => { if (open) rememberThemeTip(userId); }, [open, userId]);
  // Leaving More answers it too.
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) setWasOpen(true);
  if (wasOpen && !onMore && known !== "seen") setKnown("seen");
  return { open, close: () => setKnown("seen") };
}

import { router, usePathname } from "expo-router";
import { useEffect, useState } from "react";

import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { usePromptTurn } from "@/features/prompts/prompt-queue";

import { discoveryEligible } from "../../../../web/shared/app-experience";
import { useDiscovery } from "./discovery";
import { useExperienceSnapshot } from "./store";

/**
 * The first-login "Classic or Minimal" question (app/(app)/choose-style.tsx).
 *  - "due": never chosen (the server says so), never introduced, and both styles work here.
 *  - "pending": not known yet; other first-run prompts wait.
 *  - "done": nothing to ask.
 * Offline or unknown never asks.
 */
export function useStylePickerStatus(): "pending" | "due" | "done" {
  const userId = useSessionUserId();
  const snap = useExperienceSnapshot();
  const discovery = useDiscovery();
  const { appExperienceOn, payOn, configLoaded } = useNavigationChrome();
  if (!userId) return "done";
  if (!configLoaded) return "pending";
  if (!appExperienceOn || !payOn) return "done";
  if (!snap.loaded || snap.userId !== userId) return "pending";
  if (snap.account !== null || snap.device !== "account") return "done";
  if (!snap.confirmed || !discovery.loaded || discovery.userId !== userId) return "pending";
  const due = discoveryEligible("announcement", discovery.record, { featureEnabled: true, payAvailable: true, alreadyChosen: false, busy: false, now: 0 }); // "announcement" never depends on the time
  return due ? "due" : "done";
}

const PICKER_PATH = "/choose-style";

/**
 * Opens the question once per sign-in, and only from Home, so it never covers a link or screen
 * already open. New accounts answer it during setup (features/journey), so this is for everyone else.
 */
export function StylePickerGate() {
  const status = useStylePickerStatus();
  const userId = useSessionUserId();
  const path = usePathname();
  const [offeredTo, setOfferedTo] = useState<string | null>(null);
  const offered = offeredTo !== null && offeredTo === userId;
  const turn = usePromptTurn("choose-style", path === PICKER_PATH ? "showing" : offered ? "idle" : status === "pending" ? "deciding" : status === "due" && path === "/" ? "waiting" : "idle");
  useEffect(() => {
    if (!turn || offered || path !== "/") return;
    router.push(PICKER_PATH as never);
    // Remembered even once this page is behind the picker, so closing it never opens it again.
    setTimeout(() => setOfferedTo(userId), 0);
  }, [turn, offered, path, userId]);
  return null;
}

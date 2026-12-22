import { useEffect } from "react";
import { Platform } from "react-native";

import { captureSupported, getCaptureHealth, type CaptureHealth } from "@/features/capture/capture";
import { healthDisplay } from "@/features/capture/health-display";
import { loadTrackingDevice, TRACKING_DEVICE_QUERY } from "@/features/ios-shortcuts/IosStatusCard";
import { onIosSetupDone } from "@/features/ios-shortcuts/store";
import { useQuery } from "@/hooks/useQuery";

/**
 * Where Automatic Tracking setup stands on this phone:
 * - "checking": not known yet
 * - "needed": nothing is connected
 * - "started": connected, with something left for the person to do
 * - "done": nothing left to set up. Not proof that it works: only a real message is.
 * - "unknown": it cannot be read now, or this device cannot track
 */
export type TrackingSetup = { status: "checking" | "needed" | "started" | "done" | "unknown"; route: "/shortcuts" | "/connect" };

type Answer = Awaited<ReturnType<typeof loadTrackingDevice>> | CaptureHealth | null;
const nothing = async () => null;
const NO_OPTIONS = {};

function read(answer: Answer): TrackingSetup["status"] {
  if (!answer) return "unknown";
  if ("finished" in answer) {
    if (answer.device?.status !== "active") return "needed";
    return answer.finished ? "done" : "started";
  }
  // Android asks the capture engine itself; delivery trouble is shown on the status screen.
  const { action } = healthDisplay(answer.state);
  return action === "none" ? "done" : action === "allow_access" ? "started" : "needed";
}

/** The one answer behind the ring, Home's card and the tutorial, so they never disagree. */
export function useTrackingSetup(): TrackingSetup {
  const ios = Platform.OS === "ios";
  const { data, loading, error, refresh } = useQuery<Answer>(ios ? loadTrackingDevice : captureSupported ? getCaptureHealth : nothing, ios ? TRACKING_DEVICE_QUERY : NO_OPTIONS);
  // Setup was just finished: ask again, so a check already under way cannot bring the old answer back.
  useEffect(() => onIosSetupDone(refresh), [refresh]);
  return { status: error ? "unknown" : loading ? "checking" : read(data), route: ios ? "/shortcuts" : "/connect" };
}

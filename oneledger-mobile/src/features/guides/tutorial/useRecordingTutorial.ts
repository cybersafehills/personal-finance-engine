import { useState } from "react";

import { useTrackingSetup, type TrackingSetup } from "@/features/tracking/useTrackingSetup";

import { useGuides } from "../context";

/** What Home's card says: watch, go on watching, set it up, or finish setting it up. */
export type RecordingStage = "fresh" | "resume" | "ready" | "finish";
export type RecordingTutorial = {
  setup: TrackingSetup;
  /** The card's words, or null when there is no card. */
  stage: RecordingStage | null;
  /** The card is up, or may be about to be: Home's other suggestions wait for their turn. */
  first: boolean;
  /** The person closed the card since Home opened, so nothing else should open by itself now. */
  closedNow: boolean;
  /** Opens the tutorial: set while someone new has not seen it to the end. */
  explain: (() => void) | null;
  watch(): void;
  close(): void;
};

/**
 * Automatic Tracking is a new account's first step. For its first week Home shows one bubble
 * about it, pointing at the ring, until setup is finished or the card is closed. Closed, it stays closed on
 * this phone, and the ring still opens the tutorial.
 */
export function useRecordingTutorial(): RecordingTutorial {
  const setup = useTrackingSetup();
  const guides = useGuides();
  const [closedNow, setClosedNow] = useState(false);
  const progress = guides?.state.progress.recording?.status;
  const offered = !!guides?.isNew && !guides.state.dismissed.includes("recording");
  const left = setup.status === "needed" || setup.status === "started";
  const stage: RecordingStage | null = !offered || !guides.ready || !left ? null
    : setup.status === "started" ? "finish"
      : progress === "completed" ? "ready" : progress === "paused" ? "resume" : "fresh";
  const watch = () => guides?.start("recording");
  return {
    setup, stage, closedNow, watch,
    first: !!stage || (offered && (!guides.ready || setup.status === "checking")),
    explain: guides?.isNew && guides.ready && setup.status === "needed" && progress !== "completed" ? watch : null,
    close: () => { setClosedNow(true); guides?.dismissSuggestion("recording"); },
  };
}

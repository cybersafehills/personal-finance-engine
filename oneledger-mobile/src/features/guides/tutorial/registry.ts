import type { ComponentType } from "react";

import type { Scene } from "@/features/quick-action-guides/scenes";
import type { Messages } from "@/i18n/messages";

import type { GuideId } from "../model";
import { RecordingFoot } from "./RecordingFoot";
import { recordingScenes } from "./recording-scenes";

/**
 * The animated tutorials. To add one:
 * 1. words in i18n/areas/tutorials.ts, English and French;
 * 2. a guide in definitions.ts whose `page` is tutorialRoute(id), one step per picture;
 * 3. its pictures here, drawn with art.tsx, and the button that leads to the real thing.
 * Its place, replay and entry in Guides & help then come from the guide system.
 */
export const TUTORIALS: Partial<Record<GuideId, { scenes(m: Messages, ios: boolean): Scene[]; /** Pinned at the foot. `onAct` marks the tutorial as seen. */ Foot: ComponentType<{ onAct(): void }> }>> = {
  recording: { scenes: recordingScenes, Foot: RecordingFoot },
};

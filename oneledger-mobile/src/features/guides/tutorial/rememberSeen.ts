import { deviceStore } from "@/lib/device-store";

import { progressFor, type GuideDefinition } from "../definitions";
import { guideStorageKey, readGuides } from "../model";

/**
 * Marks a tutorial as seen from outside the signed-in app (onboarding), where the guide host is
 * not running. Home then offers the next step, not the same pictures again.
 */
export async function rememberSeen(userId: string, guide: GuideDefinition): Promise<void> {
  try {
    const key = guideStorageKey(userId);
    const state = readGuides(await deviceStore.get(key));
    await deviceStore.set(key, JSON.stringify({ ...state, progress: { ...state.progress, [guide.id]: progressFor(guide.steps, guide.steps.length - 1, "completed") } }));
  } catch {
    // Not remembered: Home offers the pictures once more.
  }
}

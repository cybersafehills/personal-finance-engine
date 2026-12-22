import { router } from "expo-router";

import { Button } from "@/components/ds";
import { useTrackingSetup } from "@/features/tracking/useTrackingSetup";
import { useMessages } from "@/i18n/messages";

/** From the tutorial into the real setup, which takes its place so Back returns to Home. */
export function RecordingFoot({ onAct }: { onAct(): void }) {
  const t = useMessages().tutorials.recording;
  const { status, route } = useTrackingSetup();
  if (status === "done") return <Button label={t.done} size="pinned" fullWidth onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />;
  return <Button label={status === "started" ? t.finish : t.setUp} size="pinned" fullWidth onPress={() => { onAct(); router.replace(route); }} />;
}

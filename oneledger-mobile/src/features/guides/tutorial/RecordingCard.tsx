import { router } from "expo-router";

import { useMessages } from "@/i18n/messages";

import { RingCard } from "./RingCard";
import type { RecordingTutorial } from "./useRecordingTutorial";

/** Home's one pending step for a new account: what the ring is for, and the way into setting it up. */
export function RecordingCard({ tutorial, gutter, top }: { tutorial: RecordingTutorial; gutter: number; top?: number }) {
  const t = useMessages().tutorials.recording.card;
  const { stage, setup, watch, close } = tutorial;
  if (!stage) return null;
  const watching = stage === "fresh" || stage === "resume";
  return (
    <RingCard
      key={stage}
      title={t[stage].title}
      body={t[stage].body}
      action={{ label: t[stage].action, onPress: watching ? watch : () => router.push(setup.route) }}
      closeLabel={t.close}
      onClose={close}
      gutter={gutter}
      top={top}
    />
  );
}

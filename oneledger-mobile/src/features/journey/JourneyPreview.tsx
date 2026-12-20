// Walks all the journey's screens with no account and no data: for judging the drawing and
// the motion on a phone. The answer layouts are not built yet, so steps show words only.
import { router } from "expo-router";
import { useState } from "react";

import { JourneyFrame } from "./JourneyFrame";
import { useMessages } from "@/i18n";

import { JOURNEY_STEPS } from "./steps";

const total = JOURNEY_STEPS.length;
const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

export function JourneyPreview({ start = 0 }: { start?: number }) {
  const [step, setStep] = useState(() => (Number.isInteger(start) && start >= 0 && start < total ? start : 0));
  const copy = useMessages().steps[JOURNEY_STEPS[step]];
  const next = () => setStep((s) => (s + 1) % total);

  return (
    <JourneyFrame
      step={step}
      progress={{ index: step, total }}
      title={copy.title}
      subtitle={copy.sub}
      primary={{ label: copy.cta, onPress: next }}
      secondary={copy.skip ? { label: copy.skip, onPress: next } : undefined}
      onBack={step > 0 ? () => setStep((s) => s - 1) : leave}
    />
  );
}

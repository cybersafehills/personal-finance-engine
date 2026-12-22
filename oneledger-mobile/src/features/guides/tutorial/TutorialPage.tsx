import { Stack } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Platform } from "react-native";

import { Screen } from "@/components/ds";
import { StepPlayer } from "@/features/quick-action-guides/StepPlayer";
import { useMessages } from "@/i18n/messages";
import { useTheme } from "@/theme/ThemeProvider";

import type { GuidesContextValue } from "../context";
import { guideStepIndex, type GuideDefinition } from "../definitions";
import type { TUTORIALS } from "./registry";

/** Plays one animated tutorial, from where the person left it. */
export function TutorialPage({ guide, tutorial, guides }: { guide: GuideDefinition; tutorial: NonNullable<(typeof TUTORIALS)["recording"]>; guides: GuidesContextValue }) {
  const { colors } = useTheme();
  const messages = useMessages();
  const [start] = useState(() => guideStepIndex(guide, guides.state.progress[guide.id], false));
  const { saveStep } = guides;
  const keep = useCallback((index: number) => saveStep(guide.id, index), [saveStep, guide.id]);
  const steps = useMemo(() => guide.steps.map(({ title, body }) => ({ title, detail: body })), [guide]);
  const scenes = useMemo(() => tutorial.scenes(messages, Platform.OS === "ios"), [tutorial, messages]);
  return (
    <Screen backgroundColor={colors.menuCanvas} footer={<tutorial.Foot onAct={() => keep(steps.length - 1)} />}>
      <Stack.Screen options={{ title: guide.title, headerStyle: { backgroundColor: colors.menuCanvas } }} />
      <StepPlayer scenes={scenes} steps={steps} words={messages.quickActions} start={start} onStep={keep} />
    </Screen>
  );
}

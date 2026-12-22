import { Redirect, Stack, useLocalSearchParams } from "expo-router";

import { QuickActionGuide } from "@/features/quick-action-guides/QuickActionGuide";
import { quickActionGuides } from "@/features/quick-action-guides/guides";

/** A phone or build without these features has nothing to follow here, so it goes back to Settings. */
export default function QuickActionGuideScreen() {
  const { guide } = useLocalSearchParams<{ guide: string }>();
  const known = quickActionGuides().find((key) => key === guide);
  if (!known) return <><Stack.Screen options={{ title: "" }} /><Redirect href="/settings" /></>;
  return <QuickActionGuide key={known} guide={known} />;
}

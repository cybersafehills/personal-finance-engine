import { Redirect, Stack, useLocalSearchParams } from "expo-router";

import { useGuides } from "@/features/guides/context";
import { TUTORIALS } from "@/features/guides/tutorial/registry";
import { TutorialPage } from "@/features/guides/tutorial/TutorialPage";

/** An animated tutorial. An unknown name goes to the list of guides. */
export default function TutorialScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guides = useGuides();
  const guide = guides?.definitions.find((item) => item.id === id && item.page);
  const tutorial = guide && TUTORIALS[guide.id];
  // The saved place is read first, so nobody sees step one and then jumps.
  if (guides && !guides.ready) return <Stack.Screen options={{ title: "" }} />;
  if (!guides || !guide || !tutorial) return <><Stack.Screen options={{ title: "" }} /><Redirect href="/guides" /></>;
  return <TutorialPage key={guide.id} guide={guide} tutorial={tutorial} guides={guides} />;
}

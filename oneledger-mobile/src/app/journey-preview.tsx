import { Redirect, useLocalSearchParams } from "expo-router";

import { JourneyPreview } from "@/features/journey/JourneyPreview";

// A route file ships in every build, so it turns itself away outside development builds.
export default function JourneyPreviewRoute() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  return __DEV__ ? <JourneyPreview start={Number(step ?? 1) - 1} /> : <Redirect href="/" />;
}

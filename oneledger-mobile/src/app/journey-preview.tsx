import { Redirect, useLocalSearchParams } from "expo-router";

import { JourneyPreview } from "@/features/journey/JourneyPreview";
import { config } from "@/lib/config";

// A route file ships in every build, so it turns itself away unless this is a development
// build or one made with the journey switched on.
export default function JourneyPreviewRoute() {
  const { step } = useLocalSearchParams<{ step?: string }>();
  return __DEV__ || config.journeyOnboarding ? <JourneyPreview start={Number(step ?? 1) - 1} /> : <Redirect href="/" />;
}

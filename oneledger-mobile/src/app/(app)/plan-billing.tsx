import { Redirect, useLocalSearchParams } from "expo-router";

import { Paywall } from "@/features/plan/Paywall";
import { useBilling } from "@/features/plan/use-billing";
import { plansVisible } from "@/features/plan/visibility";

export default function PlanAndBillingRoute() {
  const params = useLocalSearchParams();
  useBilling();
  // Reached after setup by the older flow: don't stop there on a screen that can't sell.
  if (!plansVisible() && params.context === "onboarding") return <Redirect href={params.activation === "android_tracking" ? "/connect" : params.activation === "ios_tracking" ? "/shortcuts" : "/"} />;
  return <Paywall />;
}

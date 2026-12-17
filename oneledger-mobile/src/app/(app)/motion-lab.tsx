import { Redirect } from "expo-router";

import { MotionLab } from "@/features/motion-lab/MotionLab";

// A route file ships in every build, so it turns itself away outside development.
export default function MotionLabRoute() {
  return __DEV__ ? <MotionLab /> : <Redirect href="/" />;
}

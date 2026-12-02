import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

/**
 * The system "reduce motion" setting, including a change while the app is open
 * (Reanimated's own hook only reads it at launch).
 */
export function useReduceMotion(): boolean {
  const atLaunch = useReducedMotion();
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setLive);
    return () => subscription?.remove();
  }, []);
  return live ?? atLaunch;
}

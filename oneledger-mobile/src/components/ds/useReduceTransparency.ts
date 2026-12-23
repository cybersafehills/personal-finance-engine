import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

// The last answer, so a surface mounted later starts right instead of changing in front of the person.
let known: boolean | null = null;

/**
 * iOS's "Reduce Transparency" setting, including a change while the app is open.
 * True until the phone has answered: solid is always readable, so it is the safe start.
 * `active` false (no glass on this phone anyway) asks nothing.
 */
export function useReduceTransparency(active: boolean): boolean {
  const [reduced, setReduced] = useState(known ?? true);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const apply = (value: boolean) => {
      known = value;
      if (live) setReduced(value);
    };
    const subscription = AccessibilityInfo.addEventListener("reduceTransparencyChanged", apply);
    AccessibilityInfo.isReduceTransparencyEnabled().then(apply, () => {});
    return () => {
      live = false;
      subscription?.remove();
    };
  }, [active]);
  return reduced;
}

export const resetReduceTransparencyForTests = () => {
  known = null;
};

import { Easing, withDelay, withTiming } from "react-native-reanimated";

/**
 * The Classic <-> Minimal bar switch (09_MINIMAL_MODE.md). It is rare (a setting), so it
 * may take a moment to show where things went: each tab of the arriving bar slides in
 * from the spot it held in the leaving bar, the tab that has no place fades and shrinks
 * (Plan, going to Minimal) or pops in (coming back to Classic), and the orange Pay
 * button rises over Activity or drops back into its slot (NavigationChrome). Only
 * transform and opacity move, on the UI thread. With Reduce Motion only fades remain.
 */

/** On-screen movement. */
export const MORPH_EASE = Easing.bezier(0.77, 0, 0.175, 1);
/** Entering and leaving. */
export const MORPH_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const MORPH_MS = 420;
export const FADE_MS = 200;
/** How long the leaving bar stays mounted, a little past its fade. */
export const LEAVE_MS = 260;

type Insets = { left: number; right: number };
/** Each tab's slot in the two bars; Pay is not a tab in either. */
export const DOCK_SLOTS = {
  index: { classic: 0, minimal: 0 },
  transactions: { classic: 1, minimal: 1 },
  plan: { classic: 3, minimal: null },
  more: { classic: 4, minimal: 2 },
} as const;
export type DockTab = keyof typeof DOCK_SLOTS;

/** Both floating bars keep this distance from the screen's sides. */
export const dockSide = (insets: Insets) => Math.max(12, insets.left, insets.right);
/** Centre of a Classic tab (five even slots across the floating dock, Pay in the middle). */
export function classicCentre(slot: number, width: number, insets: Insets) {
  const side = dockSide(insets);
  return side + ((width - side * 2) / 5) * (slot + 0.5);
}
/** Centre of a Minimal tab (three even slots across its floating bar). */
export function minimalCentre(slot: number, width: number, insets: Insets) {
  const side = dockSide(insets);
  return side + ((width - side * 2) / 3) * (slot + 0.5);
}

/** Starts `dx` away (where the tab was in the other bar) and settles in place. */
export function slideFrom(dx: number, delay: number, reduced: boolean) {
  return () => {
    "worklet";
    const config = { duration: reduced ? FADE_MS : MORPH_MS, easing: reduced ? MORPH_OUT : MORPH_EASE };
    return {
      initialValues: { opacity: reduced ? 0 : 0.35, transform: [{ translateX: reduced ? 0 : dx }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, config)),
        transform: [{ translateX: withDelay(delay, withTiming(0, config)) }],
      },
    };
  };
}

/** A tab with no place in the bar it leaves: grows in from slightly small, after the others start moving. */
export function popIn(delay: number, reduced: boolean) {
  return () => {
    "worklet";
    const config = { duration: reduced ? FADE_MS : 300, easing: MORPH_OUT };
    return {
      initialValues: { opacity: 0, transform: [{ scale: reduced ? 1 : 0.9 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, config)),
        transform: [{ scale: withDelay(delay, withTiming(1, config)) }],
      },
    };
  };
}

/** The arriving bar's surface. */
export function surfaceIn(reduced: boolean) {
  return () => {
    "worklet";
    return {
      initialValues: { opacity: 0, transform: [{ translateY: reduced ? 0 : 6 }] },
      animations: {
        opacity: withTiming(1, { duration: FADE_MS + 60, easing: MORPH_OUT }),
        transform: [{ translateY: withTiming(0, { duration: FADE_MS + 60, easing: MORPH_OUT }) }],
      },
    };
  };
}

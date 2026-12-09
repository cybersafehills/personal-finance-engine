import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { useMotionReduced } from "@/motion/preferences";
import { duration, spring } from "@/motion/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { useNavigationChrome } from "./NavigationChromeContext";

export const INDICATOR_WIDTH = 40;
const MAX_STRETCH = 28;

/**
 * The "liquid" selected-tab pill. Its two edges follow the same destination on
 * different springs, so it stretches in the direction of travel and settles.
 * Purely decorative: selection is announced by the tabs themselves.
 */
export function TabIndicator({ selected, home, dockWidth, tightWidth }: {
  /** Index in the dock, or -1 when no tab is current. */
  selected: number;
  /** The slot that tab takes when Pay sits in the middle. */
  home: number;
  dockWidth: number;
  tightWidth: number;
}) {
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const { compactProgress, awayProgress, payOn } = useNavigationChrome();
  const index = Math.max(0, selected);
  const lead = useSharedValue(index), trail = useSharedValue(index);
  const leadHome = useSharedValue(home), trailHome = useSharedValue(home);
  const shown = useSharedValue(selected < 0 ? 0 : 1);
  const placed = useRef(selected >= 0);

  useEffect(() => {
    shown.set(withTiming(selected < 0 ? 0 : 1, { duration: reduced ? duration.instant : duration.fast }));
    if (selected < 0) return;
    // First appearance (and reduced motion) places it; only a change slides it.
    const jump = reduced || !placed.current;
    placed.current = true;
    lead.set(jump ? selected : withSpring(selected, spring.indicator));
    trail.set(jump ? selected : withSpring(selected, spring.indicatorTrail));
    leadHome.set(jump ? home : withSpring(home, spring.indicator));
    trailHome.set(jump ? home : withSpring(home, spring.indicatorTrail));
  }, [selected, home, reduced, lead, trail, leadHome, trailHome, shown]);

  const style = useAnimatedStyle(() => {
    const c = compactProgress?.get() ?? 0;
    const away = payOn ? (awayProgress?.get() ?? 0) : 0;
    const live = dockWidth + (tightWidth - dockWidth) * c;
    // The same geometry as the tabs themselves.
    const normal = live / (payOn ? 5 : 4), detail = live / 4;
    const slot = normal + (detail - normal) * away;
    const x = (position: number, atHome: number) =>
      normal * (payOn ? atHome : position) * (1 - away) + detail * position * away + (slot - INDICATOR_WIDTH) / 2;
    const a = x(lead.get(), leadHome.get()), b = x(trail.get(), trailHome.get());
    const stretch = Math.min(MAX_STRETCH, Math.abs(a - b));
    return {
      left: a >= b ? a - stretch : a,
      width: INDICATOR_WIDTH + stretch,
      top: 10 + 7 * c,
      opacity: shown.get(),
    };
  });

  return <Animated.View testID="tab-indicator" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.pill, { backgroundColor: colors.navSelectedBg }, style]} />;
}

const styles = StyleSheet.create({
  pill: { position: "absolute", height: 26, borderRadius: 12, borderCurve: "continuous" },
});

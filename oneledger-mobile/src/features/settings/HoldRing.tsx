import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { HEADER_CONTROL } from "@/components/shell/HeaderButton";
import { useMotionReduced } from "@/motion/preferences";
import { curve, duration } from "@/motion/tokens";
import { useTheme } from "@/theme/ThemeProvider";

import { THEME_HOLD_MS } from "./theme-hold";

const GAP = 5;
const STROKE = 2.5;
const SIZE = HEADER_CONTROL + GAP * 2;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** A press this short is a tap: the ring only starts once it could be a hold. */
export const RING_DELAY_MS = 220;
/** The tip acts the hold out this many times, then rests (WCAG 2.2.2). */
const DEMO_LOOPS = 2;

/**
 * - "idle": nothing.
 * - "holding": the ring fills and closes exactly when the hold completes.
 * - "done": the closed ring opens outwards and fades, so the switch is felt to land.
 * - "demo": acts the hold out for the first-time tip.
 */
export type RingPhase = "idle" | "holding" | "done" | "demo";

/** The ring around the theme button. Decoration only: touches and screen readers pass it by. */
export function HoldRing({ phase }: { phase: RingPhase }) {
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const filled = useSharedValue(0);
  const burst = useSharedValue(0);

  useEffect(() => {
    const linear = { duration: THEME_HOLD_MS - RING_DELAY_MS, easing: Easing.linear };
    cancelAnimation(filled);
    cancelAnimation(burst);
    if (phase === "holding") {
      burst.set(0);
      filled.set(0);
      filled.set(withDelay(RING_DELAY_MS, withTiming(1, linear)));
    } else if (phase === "done") {
      filled.set(1);
      // Still, the ring just goes; otherwise it opens like a ripple.
      burst.set(withTiming(1, { duration: reduced ? duration.instant : duration.expressive, easing: Easing.bezier(...curve.enter) }));
    } else if (phase === "demo") {
      burst.set(0);
      filled.set(reduced ? 1 : 0);
      if (!reduced) {
        filled.set(withSequence(
          withRepeat(withSequence(withTiming(0, { duration: duration.instant }), withDelay(500, withTiming(1, linear))), DEMO_LOOPS),
          withTiming(1, { duration: duration.instant }),
        ));
      }
    } else {
      // Let go early: the ring unwinds, which says nothing was switched.
      burst.set(0);
      filled.set(withTiming(0, { duration: reduced ? duration.instant : duration.fast }));
    }
  }, [phase, reduced, filled, burst]);

  const arc = useAnimatedProps(() => ({ strokeDashoffset: LENGTH * (1 - filled.get()) }));
  const ring = useAnimatedStyle(() => ({
    opacity: (filled.get() > 0.01 ? 1 : 0) * (1 - burst.get()),
    transform: [{ scale: 1 + 0.45 * burst.get() }],
  }));

  return (
    <Animated.View testID={`hold-ring-${phase}`} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.ring, ring]}>
      <View style={styles.fromTop}>
        <Svg width={SIZE} height={SIZE}>
          <AnimatedCircle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke={colors.accent} strokeWidth={STROKE} strokeLinecap="round" strokeDasharray={`${LENGTH} ${LENGTH}`} animatedProps={arc} />
        </Svg>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ring: { position: "absolute", left: -GAP, top: -GAP, width: SIZE, height: SIZE },
  fromTop: { transform: [{ rotate: "-90deg" }] },
});

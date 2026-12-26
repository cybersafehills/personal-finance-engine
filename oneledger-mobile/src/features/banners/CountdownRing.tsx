import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { useTheme } from "@/theme/ThemeProvider";

const SIZE = 34;
const STROKE = 2;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * The time a banner has left, drawn around its close button: full at first, running out
 * clockwise from the top. It follows the deadline, not when it was drawn, so it is right
 * after the app was away. Decoration only: touches and screen readers pass it by.
 */
export function CountdownRing({ endsAt, durationMs }: { endsAt: number; durationMs: number }) {
  const { colors } = useTheme();
  const left = useSharedValue(1);
  useEffect(() => {
    const remaining = Math.min(durationMs, Math.max(0, endsAt - Date.now()));
    left.set(remaining / durationMs);
    // It shows time passing rather than moving for effect, so it also runs with Reduce Motion on.
    left.set(withTiming(0, { duration: remaining, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
    return () => cancelAnimation(left);
  }, [endsAt, durationMs, left]);
  // The arc's start moves on from the top, so what remains always ends back at the top.
  const arc = useAnimatedProps(() => ({ strokeDashoffset: -LENGTH * (1 - left.get()) }));
  return (
    <View testID="countdown-ring" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.ring}>
      <Svg width={SIZE} height={SIZE}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke={colors.borderSubtle} strokeWidth={STROKE} />
        <AnimatedCircle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke={colors.textPrimary} strokeWidth={STROKE} strokeDasharray={`${LENGTH} ${LENGTH}`} animatedProps={arc} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: "absolute", width: SIZE, height: SIZE, transform: [{ rotate: "-90deg" }] },
});

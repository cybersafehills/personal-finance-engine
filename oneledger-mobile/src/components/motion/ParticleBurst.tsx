import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";

import { useMotionPreferences, useMotionReduced } from "@/motion/preferences";
import { duration } from "@/motion/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export type Particle = { x: number; y: number; size: number; color: number; round: boolean };

/** A fixed fan of particles: no randomness, so it looks (and tests) the same each time. */
export function particles(count: number, spread: number): Particle[] {
  return Array.from({ length: Math.max(0, Math.min(40, count)) }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.2;
    const distance = spread * (0.55 + (i % 4) * 0.15);
    return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance, size: 6 + (i % 3) * 2, color: i % 3, round: i % 2 === 0 };
  });
}

/**
 * One short celebration for a real achievement. Draws over its parent without
 * taking touches, then removes itself. Nothing at all with reduced motion or
 * celebrations off: the screen must already say what happened in words.
 *
 * `burst` is a counter; each increase plays once.
 */
export function ParticleBurst({ burst, count = 18, spread = 110 }: { burst: number; count?: number; spread?: number }) {
  const reduced = useMotionReduced();
  const { celebrations } = useMotionPreferences();
  const [finished, setFinished] = useState(0);
  const allowed = !reduced && celebrations;
  const playing = allowed && burst > 0 && burst !== finished;

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setFinished(burst), duration.celebration);
    return () => clearTimeout(timer);
  }, [burst, playing]);

  return playing ? <Field key={burst} count={count} spread={spread} /> : null;
}

function Field({ count, spread }: { count: number; spread: number }) {
  const { colors } = useTheme();
  const t = useSharedValue(0);
  const field = useMemo(() => particles(count, spread), [count, spread]);
  const palette = [colors.brandAmber, colors.moneyPositive, colors.accent];
  useEffect(() => { t.set(withTiming(1, { duration: duration.celebration, easing: Easing.out(Easing.quad) })); }, [t]);
  return (
    <View testID="particle-burst" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.field}>
      {field.map((p, i) => <Dot key={i} particle={p} color={palette[p.color]} t={t} />)}
    </View>
  );
}

function Dot({ particle, color, t }: { particle: Particle; color: string; t: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: v < 0.6 ? 1 : (1 - v) / 0.4,
      // The squared term is gravity.
      transform: [{ translateX: particle.x * v }, { translateY: particle.y * v + 70 * v * v }],
    };
  });
  return <Animated.View style={[styles.dot, { width: particle.size, height: particle.size, borderRadius: particle.round ? particle.size / 2 : 1, backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  field: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", zIndex: 10 },
  dot: { position: "absolute" },
});

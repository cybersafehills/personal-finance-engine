import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { Text, type TextProps } from "@/components/ds/Text";
import { useMotionReduced } from "@/motion/preferences";
import { curve, duration } from "@/motion/tokens";

export type RollChar = { key: string; from: string; to: string };

/**
 * Pairs the old and new text from the right (units with units). Returns null
 * when there is nothing honest to roll: either side has no digits (masked,
 * loading, unavailable) or they are the same.
 */
export function rollPlan(from: string, to: string): RollChar[] | null {
  if (from === to || !/\d/.test(from) || !/\d/.test(to)) return null;
  const length = Math.max(from.length, to.length);
  return Array.from({ length }, (_, i) => {
    const fromEnd = length - i;
    return { key: `p${fromEnd}`, from: from.charAt(from.length - fromEnd), to: to.charAt(to.length - fromEnd) };
  });
}

/**
 * Rolls the changed digits of an already-formatted amount. No number is ever
 * calculated or interpolated here: only the old text and the new, exact text
 * are drawn. At rest it renders `children` and nothing else.
 *
 * It rolls only when `value` changes while mounted for the same `identity`
 * (another wallet is not a change), and never with reduced motion.
 */
export function AnimatedAmount({ value, identity, enabled = true, variant, color, textStyle, style, lead, trail, children }: {
  value: string;
  identity?: string;
  enabled?: boolean;
  variant?: TextProps["variant"];
  color?: TextProps["color"];
  textStyle?: StyleProp<TextStyle>;
  /** The rolling row's own layout, to match the resting text's box. */
  style?: StyleProp<ViewStyle>;
  /** Unchanging text before and after the figure while it rolls. */
  lead?: ReactNode;
  trail?: ReactNode;
  children: ReactNode;
}) {
  const reduced = useMotionReduced();
  const allowed = enabled && !reduced;
  const previous = useRef({ value, identity });
  const [roll, setRoll] = useState<{ plan: RollChar[]; up: boolean; to: string } | null>(null);

  // Before paint, so the new figure never flashes ahead of the roll.
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { value, identity };
    const plan = allowed && last.identity === identity ? rollPlan(last.value, value) : null;
    if (!plan) { setRoll(null); return; }
    // Bigger figures roll up. Compared as text so nothing is parsed or rounded.
    const digits = (s: string) => s.replace(/\D/g, "");
    const a = digits(last.value), b = digits(value);
    const up = b.length > a.length || (b.length === a.length && b > a);
    setRoll({ plan, up, to: value });
    const timer = setTimeout(() => setRoll(null), duration.expressive);
    return () => clearTimeout(timer);
  }, [value, identity, allowed]);

  // A roll left over from an older value is never shown.
  if (!roll || roll.to !== value || !allowed) return <>{children}</>;
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={value} style={[styles.row, style]}>
      {lead}
      {roll.plan.map((char) => (
        <RollingChar key={`${value}:${char.key}`} char={char} up={roll.up} variant={variant} color={color} textStyle={textStyle} />
      ))}
      {trail}
    </View>
  );
}

function RollingChar({ char, up, variant, color, textStyle }: { char: RollChar; up: boolean; variant?: TextProps["variant"]; color?: TextProps["color"]; textStyle?: StyleProp<TextStyle> }) {
  const t = useSharedValue(0);
  const height = useSharedValue(0);
  const changed = char.from !== char.to;
  useEffect(() => {
    if (changed) t.set(withTiming(1, { duration: duration.expressive, easing: Easing.bezier(...curve.standard) }));
  }, [changed, t]);
  // Until the cell is measured, the old figure stands in place.
  const incoming = useAnimatedStyle(() => ({ opacity: !changed || height.get() ? 1 : 0, transform: [{ translateY: changed ? (up ? 1 : -1) * height.get() * (1 - t.get()) : 0 }] }));
  const outgoing = useAnimatedStyle(() => ({ transform: [{ translateY: (up ? -1 : 1) * height.get() * t.get() }] }));
  const props = { variant, color, tabular: true, style: textStyle, accessibilityElementsHidden: true, importantForAccessibility: "no" as const };
  return (
    <View style={styles.cell} onLayout={({ nativeEvent: { layout } }) => height.set(layout.height)}>
      <Animated.View style={incoming}><Text {...props}>{char.to}</Text></Animated.View>
      {changed ? <Animated.View style={[styles.old, outgoing]}><Text {...props}>{char.from}</Text></Animated.View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexShrink: 1, alignItems: "flex-end" },
  cell: { overflow: "hidden" },
  old: { position: "absolute", left: 0, top: 0 },
});

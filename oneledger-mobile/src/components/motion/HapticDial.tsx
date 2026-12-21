import Feather from "@expo/vector-icons/Feather";
import { useRef } from "react";
import { Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { Text } from "@/components/ds/Text";
import { haptic } from "@/motion/haptics";
import { gesture } from "@/motion/tokens";
import { useDrag } from "@/motion/useDrag";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

export type DialRange = { min: number; max: number; step: number };

/**
 * The nearest step inside the range. Integers in, integers out, so no floating
 * point drift: work in whole units (percent, minutes, minor units).
 */
export function snap(value: number, { min, max, step }: DialRange): number {
  if (!Number.isFinite(value)) return min;
  const stepped = min + Math.round((value - min) / step) * step;
  return Math.min(max, Math.max(min, stepped));
}

/** 0 at the left (linear) or at twelve o'clock, clockwise (rotary). */
export function fractionAt(x: number, y: number, width: number, height: number, shape: "linear" | "rotary"): number {
  if (width <= 0) return 0;
  if (shape === "linear") return Math.min(1, Math.max(0, x / width));
  const turn = Math.atan2(x - width / 2, height / 2 - y) / (Math.PI * 2);
  return turn < 0 ? turn + 1 : turn;
}

const SIZE = 168;

/**
 * Pick a value by dragging, by the − / + buttons, or with a screen reader's
 * adjust gesture. A tick is felt once per step, a firmer one at either end. It
 * never replaces typing: keep an input beside it wherever the exact figure matters.
 */
export function HapticDial({ label, value, min = 0, max = 100, step = 1, shape = "linear", format = String, disabled = false, onChange }: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  shape?: "linear" | "rotary";
  format?: (value: number) => string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const styles = useStyles();
  const t = useMessages().insights.ds;
  const { colors } = useTheme();
  const size = useRef({ width: shape === "rotary" ? SIZE : 0, height: shape === "rotary" ? SIZE : 0 });
  const range = { min, max, step };
  const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const fraction = max > min ? (clamped - min) / (max - min) : 0;

  // What was last sent, so several moves within one render tick once per step.
  const sent = useRef(clamped);

  const set = (next: number, from: number) => {
    if (disabled || next === from) return;
    sent.current = next;
    haptic(next === min || next === max ? "boundary" : "selection");
    onChange(next);
  };
  // The next step in that direction, even from a typed value between steps.
  const nudge = (direction: 1 | -1) => {
    const position = (clamped - min) / step;
    set(snap(min + (direction > 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1) * step, range), clamped);
  };

  const at = (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    let f = fractionAt(locationX, locationY, size.current.width, size.current.height, shape);
    if (shape === "rotary") {
      // Do not jump from one end to the other across twelve o'clock.
      const now = (sent.current - min) / (max - min);
      if (Math.abs(f - now) > 0.5) f = now > 0.5 ? 1 : 0;
    }
    set(snap(min + f * (max - min), range), sent.current);
  };
  const drag = useDrag({
    claimOnStart: shape === "rotary" && !disabled,
    // Linear waits for sideways movement, so a vertical scroll passes through.
    claim: (dx, dy) => !disabled && Math.abs(dx) > gesture.dragSlop && (shape === "rotary" || Math.abs(dx) > Math.abs(dy)),
    onStart: (event) => { sent.current = clamped; at(event); },
    onMove: (_, event) => at(event),
  });

  const button = (direction: 1 | -1, name: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} disabled={disabled || (direction > 0 ? clamped >= max : clamped <= min)} onPress={() => nudge(direction)} style={({ pressed }) => [styles.step, pressed && styles.pressed]}>
      <Feather name={direction > 0 ? "plus" : "minus"} size={18} color={colors.accent} />
    </Pressable>
  );
  const radius = SIZE / 2 - 12, circumference = 2 * Math.PI * radius;

  return (
    <View style={[styles.row, disabled && styles.disabled]}>
      {button(-1, t.decrease(label))}
      <View
        {...drag}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: format(clamped) }}
        accessibilityState={{ disabled }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={({ nativeEvent }) => nudge(nativeEvent.actionName === "increment" ? 1 : -1)}
        onLayout={({ nativeEvent: { layout } }) => { size.current = { width: layout.width, height: layout.height }; }}
        style={shape === "rotary" ? styles.rotary : styles.linear}
      >
        {shape === "rotary" ? (
          <View pointerEvents="none" style={styles.centre}>
            <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill}>
              <Circle cx={SIZE / 2} cy={SIZE / 2} r={radius} fill="none" stroke={colors.borderSubtle} strokeWidth={14} />
              <Circle cx={SIZE / 2} cy={SIZE / 2} r={radius} fill="none" stroke={colors.accent} strokeWidth={14} strokeDasharray={`${circumference}`} strokeDashoffset={circumference * (1 - fraction)} rotation={-90} origin={`${SIZE / 2}, ${SIZE / 2}`} />
            </Svg>
            <Text variant="title" tabular>{format(clamped)}</Text>
          </View>
        ) : (
          <View pointerEvents="none" style={styles.track}>
            <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
            <View style={[styles.thumb, { left: `${fraction * 100}%` }]} />
          </View>
        )}
      </View>
      {button(1, t.increase(label))}
    </View>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  disabled: { opacity: 0.5 },
  step: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, borderRadius: radii.pill, borderWidth: 1, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  pressed: { backgroundColor: c.background },
  linear: { flex: 1, height: MIN_TOUCH_TARGET, justifyContent: "center", paddingHorizontal: 0 },
  track: { height: 6, borderRadius: radii.pill, backgroundColor: c.borderSubtle },
  fill: { height: 6, borderRadius: radii.pill, backgroundColor: c.accent },
  thumb: { position: "absolute", top: -9, marginLeft: -12, width: 24, height: 24, borderRadius: radii.pill, backgroundColor: c.surface, borderWidth: 3, borderColor: c.accent },
  rotary: { width: SIZE, height: SIZE },
  centre: { width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center" },
}));

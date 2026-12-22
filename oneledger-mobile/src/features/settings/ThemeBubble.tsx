import Feather from "@expo/vector-icons/Feather";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cubicBezier, FadeOut, ReduceMotion } from "react-native-reanimated";

import { Button, Text } from "@/components/ds";
import { HEADER_CONTROL } from "@/components/shell/HeaderButton";
import { useMotionReduced } from "@/motion/preferences";
import { curve, duration } from "@/motion/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { FLOATING_SHADOW, space } from "@/theme/tokens";

type Icon = ComponentProps<typeof Feather>["name"];

// The bell sits to the right of the theme button; bubbles line up with its edge.
const PAST_BUTTON = HEADER_CONTROL + space[2];
const WIDTH = 272;
const POINTER = 12;
const EASE = cubicBezier(...curve.enter);
const ARRIVE = { from: { opacity: 0, transform: [{ translateY: -8 }, { scale: 0.92 }] }, to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] } };

/** Hangs a bubble under the theme button, its pointer on the button's middle, growing out of it. */
function Hanging({ children, color, passive }: { children: ReactNode; color: string; passive?: boolean }) {
  const reduced = useMotionReduced();
  return (
    <Animated.View
      pointerEvents={passive ? "none" : "box-none"}
      exiting={FadeOut.duration(duration.fast).reduceMotion(ReduceMotion.System)}
      style={[styles.hanging, reduced ? null : { animationName: ARRIVE, animationDuration: duration.standard, animationTimingFunction: EASE }]}
    >
      <View style={[styles.pointer, { backgroundColor: color }]} />
      {children}
    </Animated.View>
  );
}

/** The short notice: what the button just turned on. It goes by itself and never takes a touch. */
export function SwitchNotice({ icon, title, detail, failed }: { icon: Icon; title: string; detail?: string; failed?: boolean }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Hanging color={colors.textPrimary} passive>
      <View testID="switch-notice" style={s.notice}>
        <Feather name={failed ? "alert-circle" : icon} size={18} color={colors.background} />
        <View style={styles.words}>
          <Text variant="label" color="background" style={styles.strong}>{title}</Text>
          {detail ? <Text variant="caption" color="background" style={styles.quiet}>{detail}</Text> : null}
        </View>
      </View>
    </Hanging>
  );
}

/** The first-time tip. It stays until answered, and leaves the page behind it usable. */
export function SwitchTip({ title, body, action, onClose }: { title: string; body: string; action: string; onClose(): void }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Hanging color={colors.surface}>
      <View testID="switch-tip" style={s.tip}>
        <Text variant="bodyStrong" accessibilityRole="header">{title}</Text>
        <Text variant="label" color="textSecondary">{body}</Text>
        <View style={styles.action}><Button label={action} size="sm" onPress={onClose} /></View>
      </View>
    </Hanging>
  );
}

const styles = StyleSheet.create({
  hanging: { position: "absolute", top: HEADER_CONTROL + space[3], right: -PAST_BUTTON, width: WIDTH, alignItems: "flex-end", transformOrigin: `${WIDTH - PAST_BUTTON - HEADER_CONTROL / 2}px 0px` },
  pointer: { position: "absolute", top: -POINTER / 2 + 1, right: PAST_BUTTON + (HEADER_CONTROL - POINTER) / 2, width: POINTER, height: POINTER, borderRadius: 2, transform: [{ rotate: "45deg" }] },
  words: { flexShrink: 1 },
  strong: { fontWeight: "600" },
  quiet: { opacity: 0.8 },
  action: { alignSelf: "flex-end", marginTop: space[1] },
});

const useStyles = makeStyles((c) => StyleSheet.create({
  // Wide enough to always reach under the pointer.
  notice: { minWidth: 120, maxWidth: WIDTH, minHeight: 44, flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: 14, backgroundColor: c.textPrimary, boxShadow: FLOATING_SHADOW },
  tip: { width: WIDTH, padding: space[4], gap: space[1], borderRadius: 16, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderSubtle, boxShadow: "0 6px 24px rgba(0,0,0,0.16)" },
}));

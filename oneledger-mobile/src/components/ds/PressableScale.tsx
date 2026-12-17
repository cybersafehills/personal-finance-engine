import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";

import { useMotionReduced } from "@/motion/preferences";
import { curve, duration } from "@/motion/tokens";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const EASE_OUT = cubicBezier(...curve.enter);

/** Animate the press target itself. A second flex child breaks intrinsic sizing in native ScrollViews. */
export function PressableScale({
  style, children, onPressIn, onPressOut, disabled, ...rest
}: Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle> | ((pressed: boolean) => StyleProp<ViewStyle>);
  children: ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  const reduced = useMotionReduced();
  const active = pressed && !disabled;
  const controlStyle = typeof style === "function" ? style(active) : style;
  const transforms = StyleSheet.flatten(controlStyle)?.transform;
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(event) => { if (!disabled) setPressed(true); onPressIn?.(event); }}
      onPressOut={(event) => { setPressed(false); onPressOut?.(event); }}
      style={[
        controlStyle,
        {
          transform: [
            ...(Array.isArray(transforms) ? transforms : []),
            { scale: active && !reduced ? 0.98 : 1 },
          ],
          transitionProperty: "transform",
          transitionDuration: reduced ? duration.instant : active ? duration.micro : duration.fast,
          transitionTimingFunction: EASE_OUT,
        },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}

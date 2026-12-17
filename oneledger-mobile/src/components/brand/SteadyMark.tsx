import { StyleSheet, View } from "react-native";
import Animated, { Easing, Keyframe, ReduceMotion } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { useTheme } from "@/theme/ThemeProvider";

import { isBrandMotionEnabled } from "./flags";
import { STEADY_ASPECT, STEADY_CRADLE, STEADY_INSERT, STEADY_L, STEADY_SEAM, STEADY_VIEWBOX } from "./steady-mark-paths";
import { useMotionReduced } from "@/motion/preferences";

const EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);

// Cradle, then the insert settling into it, then the L: 640ms in all, once,
// when the view first mounts. The same timing as the web splash.
const cradleIn = new Keyframe({ 0: { opacity: 0.35 }, 100: { opacity: 1, easing: EASE_OUT } })
  .duration(300)
  .reduceMotion(ReduceMotion.System);
const part = (from: { x: number; y: number }, delay: number) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateX: from.x }, { translateY: from.y }] },
    100: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }], easing: EASE_OUT },
  })
    .duration(340)
    .delay(delay)
    .reduceMotion(ReduceMotion.System);

/**
 * The Steady mark drawn from the approved paths, one layer per part so each can
 * move as a plain view. Decoration only: nothing waits for it and it never
 * stands for the outcome of a sign-in or anything else.
 */
/** `onDark` draws it for a dark or light picture of its own, whatever the app theme. */
export function SteadyMark({ width, animated = false, onDark }: { width: number; animated?: boolean; onDark?: boolean }) {
  const { isDark: themeDark, colors } = useTheme();
  const isDark = onDark ?? themeDark;
  const reduced = useMotionReduced();
  const height = width / STEADY_ASPECT;
  const body = isDark ? colors.brandCream : colors.brandOlive;
  // Points per viewBox unit, to move the parts the same distance as on the web.
  const unit = width / 236;
  const moving = animated && !reduced && isBrandMotionEnabled();

  const layer = (paths: { d: string; fill: string }[]) => (
    <Svg width={width} height={height} viewBox={STEADY_VIEWBOX}>
      {paths.map(({ d, fill }) => (
        <Path key={d.slice(0, 24)} d={d} fill={fill} fillRule="evenodd" />
      ))}
    </Svg>
  );
  const cradle = layer([{ d: STEADY_CRADLE, fill: body }]);
  const seam = layer([{ d: STEADY_SEAM, fill: colors.brandLime }]);
  const insert = layer([{ d: STEADY_INSERT, fill: colors.brandLime }]);
  const letter = layer([{ d: STEADY_L, fill: body }]);
  // Stacking matches the master: both olive parts below both lime parts.
  const parts = [
    { key: "cradle", art: cradle, entering: cradleIn },
    { key: "l", art: letter, entering: part({ x: 10 * unit, y: 0 }, 300) },
    { key: "seam", art: seam, entering: cradleIn },
    { key: "insert", art: insert, entering: part({ x: 0, y: -12 * unit }, 140) },
  ];

  return (
    <View
      style={{ width, height }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={moving ? "steady-mark-animated" : "steady-mark"}
    >
      {parts.map(({ key, art, entering }) =>
        moving ? (
          <Animated.View key={key} style={StyleSheet.absoluteFill} entering={entering}>
            {art}
          </Animated.View>
        ) : (
          <View key={key} style={StyleSheet.absoluteFill}>
            {art}
          </View>
        ),
      )}
    </View>
  );
}

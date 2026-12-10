import { useId, useRef, type ReactNode } from "react";
import { StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { useMotionReduced } from "@/motion/preferences";
import { gesture, spring } from "@/motion/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const clamp = (n: number) => Math.min(1, Math.max(-1, n));

/** Degrees of tilt for a touch at (x, y): each edge leans away from the finger. */
export function tiltFor(x: number, y: number, width: number, height: number, max: number = gesture.maxTilt) {
  if (width <= 0 || height <= 0) return { rotateX: 0, rotateY: 0 };
  return { rotateX: -clamp((y / height) * 2 - 1) * max, rotateY: clamp((x / width) * 2 - 1) * max };
}

/**
 * A little depth under the finger. It only watches touches (it never claims
 * them), so scrolling, swiping and buttons inside keep working. No motion
 * sensors are read. With reduced motion it is an ordinary, still view.
 */
export function TiltShineCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useMotionReduced();
  const { colors } = useTheme();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const size = useRef({ width: 0, height: 0 });
  const x = useSharedValue(0), y = useSharedValue(0), shine = useSharedValue(0), shineX = useSharedValue(0);

  const track = (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    const tilt = tiltFor(locationX, locationY, size.current.width, size.current.height);
    x.set(withSpring(tilt.rotateX, spring.recover));
    y.set(withSpring(tilt.rotateY, spring.recover));
    shineX.set(locationX - size.current.width / 2);
    shine.set(withSpring(1, spring.recover));
  };
  const rest = () => {
    x.set(withSpring(0, spring.recover));
    y.set(withSpring(0, spring.recover));
    shine.set(withSpring(0, spring.recover));
  };

  const card = useAnimatedStyle(() => ({ transform: [{ perspective: 900 }, { rotateX: `${x.get()}deg` }, { rotateY: `${y.get()}deg` }] }));
  const light = useAnimatedStyle(() => ({ opacity: shine.get(), transform: [{ translateX: shineX.get() }] }));

  if (reduced) return <View testID="tilt-card" style={style}>{children}</View>;
  return (
    <Animated.View
      testID="tilt-card"
      style={[style, styles.clip, card]}
      onLayout={({ nativeEvent: { layout } }) => { size.current = { width: layout.width, height: layout.height }; }}
      onTouchStart={track}
      onTouchMove={track}
      onTouchEnd={rest}
      onTouchCancel={rest}
    >
      {children}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, light]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0.3" stopColor={colors.onSolid} stopOpacity={0} />
              <Stop offset="0.5" stopColor={colors.onSolid} stopOpacity={0.18} />
              <Stop offset="0.7" stopColor={colors.onSolid} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: "hidden" } });

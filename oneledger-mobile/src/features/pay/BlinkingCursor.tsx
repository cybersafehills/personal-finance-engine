import { useEffect } from "react";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useTheme } from "@/theme/ThemeProvider";

/** The text cursor for a figure the app draws itself, where there is no text box to blink one. */
export function BlinkingCursor({ height }: { height: number }) {
  const { colors } = useTheme();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(withSequence(withDelay(500, withTiming(0, { duration: 0 })), withDelay(500, withTiming(1, { duration: 0 }))), -1);
  }, [opacity]);
  const blink = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View testID="amount-cursor" accessible={false} style={[{ width: 2, height, borderRadius: 1, backgroundColor: colors.accent }, blink]} />;
}

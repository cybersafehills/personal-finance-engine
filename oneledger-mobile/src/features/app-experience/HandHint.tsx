import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { Text } from "@/components/ds";
import { HINT_INK, HINT_LIGHT, radii, space } from "@/theme/tokens";

const EASE = cubicBezier(0.23, 1, 0.32, 1);
// The hand sits on top of screenshots of both themes, so it keeps one white-on-black look.
const HAND = HINT_LIGHT;
const INK = HINT_INK;

// One loop of each gesture: arrive, press, (stay,) lift.
const MOVES = {
  hold: {
    hand: {
      "0%": { opacity: 0, transform: [{ translateX: 18 }, { translateY: 18 }, { scale: 1 }] },
      "18%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      "28%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.86 }] },
      "80%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.86 }] },
      "100%": { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
    },
    ring: {
      "0%": { opacity: 0, transform: [{ scale: 0.6 }] },
      "24%": { opacity: 0, transform: [{ scale: 0.6 }] },
      "34%": { opacity: 0.9, transform: [{ scale: 0.8 }] },
      "80%": { opacity: 0.9, transform: [{ scale: 1.25 }] },
      "100%": { opacity: 0, transform: [{ scale: 1.4 }] },
    },
  },
  // Arrive, press, slide to the left the way a finger turns a page, lift. It starts
  // where it is placed, so it can stand at the edge of a page.
  swipe: {
    hand: {
      "0%": { opacity: 0, transform: [{ translateX: 6 }, { translateY: 14 }, { scale: 1 }] },
      "18%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      "28%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.86 }] },
      "66%": { opacity: 1, transform: [{ translateX: -80 }, { translateY: 0 }, { scale: 0.86 }] },
      "78%": { opacity: 1, transform: [{ translateX: -80 }, { translateY: 0 }, { scale: 1 }] },
      "100%": { opacity: 0, transform: [{ translateX: -80 }, { translateY: 0 }, { scale: 1 }] },
    },
    ring: {
      "0%": { opacity: 0, transform: [{ translateX: 0 }, { scale: 0.6 }] },
      "24%": { opacity: 0, transform: [{ translateX: 0 }, { scale: 0.6 }] },
      "32%": { opacity: 0.9, transform: [{ translateX: 0 }, { scale: 0.9 }] },
      "66%": { opacity: 0.9, transform: [{ translateX: -80 }, { scale: 0.9 }] },
      "78%": { opacity: 0, transform: [{ translateX: -80 }, { scale: 1.4 }] },
      "100%": { opacity: 0, transform: [{ translateX: -80 }, { scale: 1.4 }] },
    },
  },
  tap: {
    hand: {
      "0%": { opacity: 0, transform: [{ translateX: 18 }, { translateY: 18 }, { scale: 1 }] },
      "30%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      "42%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.86 }] },
      "54%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      "85%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
      "100%": { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
    },
    ring: {
      "0%": { opacity: 0, transform: [{ scale: 0.5 }] },
      "40%": { opacity: 0, transform: [{ scale: 0.5 }] },
      "48%": { opacity: 0.9, transform: [{ scale: 0.8 }] },
      "75%": { opacity: 0, transform: [{ scale: 1.5 }] },
      "100%": { opacity: 0, transform: [{ scale: 1.5 }] },
    },
  },
};

/** How long one turn of a gesture takes. */
export const HAND_LOOP_MS = 2500;

/** The pointing hand on its own. Tilted like a system pointer: the finger leans left, the wrist sits to the right. */
export function Hand() {
  return (
    <View style={styles.tilt}>
      <Svg width={33} height={33} viewBox="0 0 24 24">
        {/* A pointing hand; the fingertip is at the top left of centre. */}
        <Path
          d="M8 13V4.5a1.5 1.5 0 0 1 3 0V11V9.5a1.5 1.5 0 0 1 3 0V11v-.5a1.5 1.5 0 0 1 3 0V12v-.3a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-2c-2.2 0-3.5-.7-4.8-2.2l-2.900-3.700a1.6 1.6 0 0 1 2.4-2.1L8 15.500Z"
          fill={HAND}
          stroke={INK}
          strokeWidth={1.3}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

/** A small hand that acts out a gesture. Decoration only: touches and screen readers pass it by. */
export function HandHint({ gesture, label, onDark, style }: { gesture: keyof typeof MOVES; label: string; /** The preview underneath is the dark one, so the label turns white. */ onDark: boolean; style?: StyleProp<ViewStyle> }) {
  const loop = { animationDuration: HAND_LOOP_MS, animationIterationCount: "infinite" as const, animationTimingFunction: EASE };
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.root, style]}>
      <View style={styles.stage}>
        <Animated.View style={[styles.ring, { animationName: MOVES[gesture].ring, ...loop }]} />
        <Animated.View style={[styles.hand, { animationName: MOVES[gesture].hand, ...loop }]}>
          <Hand />
        </Animated.View>
      </View>
      <View style={[styles.bubble, onDark && styles.bubbleOnDark]}>
        <Text variant="label" style={[styles.label, onDark && styles.labelOnDark]}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", alignItems: "center", gap: space[1], zIndex: 2 },
  stage: { width: 36, height: 36 },
  // Centred on the fingertip.
  ring: { position: "absolute", left: -2, top: -11, width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: HAND, backgroundColor: "rgba(17,17,17,0.25)" },
  hand: { position: "absolute", left: 0, top: 0 },
  // Turns about the fingertip, so it still lands on the middle of the ring.
  tilt: { transformOrigin: "13px 4px", transform: [{ rotate: "-28deg" }] },
  bubble: { paddingHorizontal: space[3], paddingVertical: space[1], borderRadius: radii.pill, backgroundColor: INK, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  bubbleOnDark: { backgroundColor: HAND, borderColor: "rgba(17,17,17,0.35)" },
  label: { color: HAND },
  labelOnDark: { color: INK },
});

import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";

import { PressableScale } from "@/components/ds/PressableScale";
import { HEADER_CONTROL } from "@/components/shell/HeaderButton";
import { useRecordingTutorial } from "@/features/guides/tutorial/useRecordingTutorial";
import { useMotionReduced } from "@/motion/preferences";
import { withAlpha } from "@/theme/alpha";
import { useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

const SIZE = HEADER_CONTROL;
const STROKE = 3;
const RADIUS = (SIZE - STROKE) / 2;
const LENGTH = 2 * Math.PI * RADIUS;
const TURN = { from: { transform: [{ rotate: "0deg" }] }, to: { transform: [{ rotate: "360deg" }] } };

/**
 * Home's invitation to set up Automatic Tracking: a round button beside the
 * profile picture with a line running around it. The same on iPhone and
 * Android. Gone once tracking is set, and not shown while that is unknown,
 * so it never nags someone who is done. Someone new is shown what it is first
 * (the animated tutorial), then goes straight to setup.
 */
export function TrackingRing() {
  const { setup, explain } = useRecordingTutorial();
  if (setup.status !== "needed" && setup.status !== "started") return null;
  return <Ring onPress={explain ?? (() => router.push(setup.route))} />;
}

function Ring({ onPress }: { onPress(): void }) {
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const m = useMessages();
  return (
    <PressableScale
      testID="tracking-ring"
      accessibilityRole="button"
      accessibilityLabel={m.connect.tracking.ringLabel}
      accessibilityHint={m.connect.tracking.ringHint}
      onPress={onPress}
      style={[styles.button, { backgroundColor: withAlpha(colors.brandAmber, 0.12) }]}
    >
      <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill} accessible={false}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke={withAlpha(colors.brandAmber, 0.25)} strokeWidth={STROKE} />
      </Svg>
      <Animated.View
        testID={reduced ? "tracking-ring-still" : "tracking-ring-moving"}
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          reduced ? null : { animationName: TURN, animationDuration: "1.6s", animationIterationCount: "infinite", animationTimingFunction: "linear" },
        ]}
      >
        <Svg width={SIZE} height={SIZE} accessible={false}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke={colors.brandAmber} strokeWidth={STROKE} strokeLinecap="round" strokeDasharray={`${LENGTH * 0.3} ${LENGTH}`} />
        </Svg>
      </Animated.View>
      <View pointerEvents="none"><Feather name="zap" size={20} color={colors.brandAmber} /></View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: "center", justifyContent: "center" },
});

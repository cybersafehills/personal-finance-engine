import { useMessages } from "@/i18n/messages";
import { useCallback, useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { useReduceMotion } from "@/components/brand/useReduceMotion";
import { Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { hitSlopFor, CONTROL_HEIGHT, radii, space } from "@/theme/tokens";


const EASE = Easing.bezier(0.45, 0, 0.2, 1);
const SWAP_MS = 500;

/**
 * A tiny phone that shows the difference: it starts on Classic (the
 * dashboard), turns into Express (Pay first), back, and settles on Express.
 * Drawn from the app's own colours, so it follows light and dark mode and
 * needs no video file. It runs for under 5 seconds and then stops (WCAG 2.2.2),
 * with a "Replay" control. With "reduce motion" on, it is a still,
 * side-by-side picture of both. Decorative to a screen reader beyond one label;
 * the card's text says the same thing in words.
 */
export function ExperienceMorph() {
  const reduceMotion = useReduceMotion();
  const words = useMessages().insights;
  const COPY = words.experience.payPrompt;
  const styles = useStyles();
  const progress = useSharedValue(0);

  const play = useCallback(() => {
    cancelAnimation(progress);
    progress.set(0);
    const to = (v: number, delay: number) => withDelay(delay, withTiming(v, { duration: SWAP_MS, easing: EASE }));
    // ~3.8s in all: Classic, Express, Classic, then rest on Express.
    progress.set(withSequence(to(1, 700), to(0, 900), to(1, 700)));
  }, [progress]);

  useEffect(() => {
    if (reduceMotion) {
      progress.set(1);
      return;
    }
    play();
    return () => cancelAnimation(progress);
  }, [reduceMotion, play, progress]);

  const classicStyle = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [{ translateX: -10 * progress.value }],
  }));
  const expressStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateX: 10 * (1 - progress.value) }],
  }));

  if (reduceMotion) {
    return (
      <View style={styles.still} accessible accessibilityRole="image" accessibilityLabel={COPY.animationLabel}>
        <View style={styles.stillItem}>
          <Phone><ClassicScreen /></Phone>
          <Text variant="caption" color="textSecondary">{COPY.classic}</Text>
        </View>
        <View style={styles.stillItem}>
          <Phone><ExpressScreen /></Phone>
          <Text variant="caption" color="textSecondary">{COPY.express}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View accessible accessibilityRole="image" accessibilityLabel={COPY.animationLabel} style={styles.wrap}>
        <Phone>
          <Animated.View style={[StyleSheet.absoluteFill, classicStyle]}><ClassicScreen /></Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, expressStyle]}><ExpressScreen /></Animated.View>
        </Phone>
        <View style={styles.labels} importantForAccessibility="no-hide-descendants">
          <Animated.View style={classicStyle}><Text variant="caption" color="textSecondary">{COPY.classic}</Text></Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, expressStyle]}>
            <Text variant="caption" color="accent">{COPY.express}</Text>
          </Animated.View>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={words.experienceScreen.replayA11y} hitSlop={hitSlopFor(CONTROL_HEIGHT.sm)} onPress={play}>
        <Text variant="caption" color="accent">{words.experienceScreen.replay}</Text>
      </Pressable>
    </View>
  );
}

function Phone({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  return <View style={styles.phone}>{children}</View>;
}

/** The dashboard: a balance, a small chart, recent activity. */
function ClassicScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.screen}>
      <View style={[styles.bar, { width: "45%" }]} />
      <View style={[styles.block, { backgroundColor: colors.accent, height: 22 }]} />
      <View style={styles.chart}>
        {[10, 16, 8, 20, 13].map((h, i) => <View key={i} style={[styles.chartBar, { height: h }]} />)}
      </View>
      <View style={[styles.bar, { width: "90%" }]} />
      <View style={[styles.bar, { width: "70%" }]} />
    </View>
  );
}

/** Pay first: the payment actions, people you pay, then recent payments. */
function ExpressScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.screen}>
      <View style={[styles.bar, { width: "30%" }]} />
      <View style={styles.grid}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[styles.tile, i === 0 && { backgroundColor: colors.accent }]} />
        ))}
      </View>
      <View style={styles.people}>
        {[0, 1, 2].map((i) => <View key={i} style={styles.dot} />)}
      </View>
      <View style={[styles.bar, { width: "80%" }]} />
    </View>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    wrap: { alignItems: "center", gap: space[1] },
    still: { flexDirection: "row", gap: space[2] },
    stillItem: { alignItems: "center", gap: space[1] },
    phone: {
      width: 64,
      height: 96,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: c.borderSubtle,
      backgroundColor: c.background,
      overflow: "hidden",
    },
    screen: { flex: 1, gap: 4, padding: 6 },
    bar: { height: 4, borderRadius: radii.pill, backgroundColor: c.borderSubtle },
    block: { borderRadius: 4, width: "100%" },
    chart: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 20 },
    chartBar: { flex: 1, borderRadius: 2, backgroundColor: c.borderSubtle },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 3 },
    tile: { width: 14, height: 14, borderRadius: 3, backgroundColor: c.borderSubtle },
    people: { flexDirection: "row", gap: 4 },
    dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: c.borderSubtle },
    labels: { height: 16, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
    center: { alignItems: "center", justifyContent: "center" },
  }),
);

import Feather from "@expo/vector-icons/Feather";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import type { QuickActionWords, Step } from "@/i18n/areas/quickActions";
import { useMotionReduced } from "@/motion/preferences";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";

import { PhoneStage } from "./PhoneStage";
import type { Scene } from "./scenes";

/** Long enough to read a title and one short line. */
export const STEP_MS = 4200;
const FILL = { from: { width: "0%" as const }, to: { width: "100%" as const } };

/** Plays one walkthrough. Mount it with a new `key` to start another from its first step. */
export function StepPlayer({ scenes, steps, words, start = 0, onStep }: { scenes: Scene[]; steps: Step[]; words: QuickActionWords; /** The step to open on, for someone coming back. */ start?: number; /** Told each step as it is shown, so a place can be kept. */ onStep?: (index: number) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const [index, setIndex] = useState(start);
  const [wanted, setWanted] = useState(true);
  const [focused, setFocused] = useState(true);
  const [spoken, setSpoken] = useState(false);
  /** Counts replays of a step, so its finger moves again. */
  const [take, setTake] = useState(0);
  const last = index === steps.length - 1;
  // Pressing Play still works with Reduce Motion on; it just never starts by itself.
  const [pressed, setPressed] = useState(false);
  const playing = wanted && focused && !last && (pressed || (!reduced && !spoken));

  // With VoiceOver the words must not change while they are being read.
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (live) setSpoken(on); }, () => {});
    const change = AccessibilityInfo.addEventListener("screenReaderChanged", setSpoken);
    return () => { live = false; change?.remove(); };
  }, []);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setIndex((now) => Math.min(now + 1, steps.length - 1)), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, index, take, steps.length]);

  useEffect(() => { onStep?.(index); }, [index, onStep]);

  const go = (to: number) => { setWanted(false); setPressed(false); setIndex(to); };
  const toggle = () => {
    if (playing) { setWanted(false); setPressed(false); return; }
    if (last) setIndex(0);
    setTake((n) => n + 1);
    setWanted(true);
    setPressed(true);
  };
  const w = words.player;
  const step = steps[index];
  return (
    <View style={styles.card}>
      <PhoneStage scene={scenes[index]} words={words} still={reduced} playKey={`${index}-${take}`} />
      <View style={styles.progress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {steps.map((_, i) => (
          <View key={i} style={styles.track}>
            {i < index || (i === index && !playing) ? <View style={[styles.fill, styles.full]} /> : null}
            {i === index && playing ? <Animated.View key={take} style={[styles.fill, reduced ? styles.full : { animationName: FILL, animationDuration: STEP_MS, animationTimingFunction: "linear", animationFillMode: "both" }]} /> : null}
          </View>
        ))}
      </View>
      <View style={styles.controls}>
        <Text variant="label" color="menuMuted" tabular style={styles.grow} accessibilityElementsHidden importantForAccessibility="no">{w.step(index + 1, steps.length)}</Text>
        <Round icon="chevron-left" label={w.back} disabled={index === 0} onPress={() => go(index - 1)} color={colors.menuText} />
        <Round icon={playing ? "pause" : last ? "rotate-ccw" : "play"} label={playing ? w.pause : last ? w.again : w.play} onPress={toggle} color={colors.menuText} />
        <Round icon="chevron-right" label={w.next} disabled={last} onPress={() => go(index + 1)} color={colors.menuText} />
      </View>
      <View accessible accessibilityLiveRegion={playing ? "none" : "polite"} accessibilityLabel={`${w.step(index + 1, steps.length)}. ${step.title}. ${step.detail}`} style={styles.words}>
        <Text variant="heading" color="menuText">{step.title}</Text>
        <Text color="menuMuted">{step.detail}</Text>
      </View>
    </View>
  );
}

function Round({ icon, label, disabled = false, onPress, color }: { icon: "chevron-left" | "chevron-right" | "play" | "pause" | "rotate-ccw"; label: string; disabled?: boolean; onPress(): void; color: string }) {
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={(down) => [styles.round, down && styles.roundDown, disabled && styles.off]}>
      <Feather name={icon} size={icon.startsWith("chevron") ? 22 : 18} color={color} />
    </PressableScale>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  card: { width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: colors.surface, borderRadius: 28, padding: space[4], paddingTop: space[5], gap: space[3] },
  progress: { flexDirection: "row", gap: space[1] },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: colors.borderSubtle },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  full: { width: "100%" },
  /** Room for a two-line title or detail, so the page under it stays put from step to step. */
  words: { minHeight: 68, gap: space[1] },
  controls: { flexDirection: "row", alignItems: "center", gap: space[2] },
  grow: { flex: 1 },
  round: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.menuCanvas },
  roundDown: { backgroundColor: colors.accentBg },
  off: { opacity: 0.35 },
}));

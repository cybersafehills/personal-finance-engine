// Every journey screen: the world behind, then back and progress, a title, whatever the step
// asks (children) and its buttons.
import Feather from "@expo/vector-icons/Feather";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, PixelRatio, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from "react-native";
import Animated, { FadeIn, Keyframe } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { FOLD_ASSETS } from "@/components/brand/fold";
import { FoldFigure } from "@/components/brand/FoldFigure";
import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import type { Answers } from "@/features/growth/flow";
import { useMotionReduced } from "@/motion/preferences";
import { fonts } from "@/theme/typography";
import { NEXT_FIELD_ROOM, RevealFocusedField, useFocusedFieldInView } from "@/hooks/useFocusedFieldInView";
import { journey } from "@/theme/journey-art";

import { H, PY, W, layoutFor, type Layout } from "./geometry";
import { Ground } from "./Ground";
import { Mountain, Sky } from "./Sky";
import { journeyInk, setJourneyLook, useJourneyLook } from "./look";
import { journeyProgress } from "./progress";
import { CAST, JOURNEY_STEPS, NEED, skyAt, type Need } from "./steps";
import { useMessages } from "@/i18n";
import en from "@/i18n/messages/en";
import { keyboardBehavior } from "@/lib/keyboard";

type Action = { label: string; onPress(): void; disabled?: boolean; loading?: boolean };

export type JourneyFrameProps = {
  /** Which place on the path, 0 to 14. */
  step: number;
  /**
   * Position in walking order, 0 to 14: among the screens this person sees during the
   * introduction (the questions' order can change), then the place on the path. See progress.ts.
   */
  progress: number;
  title: string;
  subtitle?: string;
  primary: Action;
  secondary?: { label: string; onPress(): void };
  onBack?(): void;
  /** Planted beside the path as the person answers. */
  answers?: Answers;
  /** A small extra just above the main button, clear of Fold. */
  note?: ReactNode;
  /** Must this step be answered? By default from the place on the path; null for no mark. */
  need?: Need | null;
  /** Said under the main button while it is off, so the person knows what it waits for. */
  hint?: string;
  /** Before the account: leave the questions and go straight to creating it. */
  onSkipToSignUp?(): void;
  children?: ReactNode;
};

/** Fold hops the last bit of the way. */
const stride = new Keyframe({
  0: { opacity: 0, transform: [{ translateX: 60 }, { translateY: 0 }] },
  25: { opacity: 1, transform: [{ translateX: 44 }, { translateY: -9 }] },
  45: { opacity: 1, transform: [{ translateX: 28 }, { translateY: 0 }] },
  65: { opacity: 1, transform: [{ translateX: 15 }, { translateY: -7 }] },
  85: { opacity: 1, transform: [{ translateX: 5 }, { translateY: 0 }] },
  100: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }] },
}).duration(1000);

function Fold({ step, layout, screenWidth, still }: { step: number; layout: Layout; screenWidth: number; still: boolean }) {
  const [pose, x, below, tall] = CAST[step];
  const { scale, drop, compact } = layout;
  const height = Math.round(tall * scale * (compact ? 0.8 : 1));
  const width = (height * FOLD_ASSETS[pose].width) / FOLD_ASSETS[pose].height;
  return (
    <Animated.View
      key={step}
      entering={still ? undefined : stride}
      style={{ position: "absolute", left: screenWidth / 2 + (x - W / 2) * scale - width / 2, bottom: (H - PY[step] - below) * scale - drop }}
    >
      <FoldFigure pose={pose} height={height} />
    </Animated.View>
  );
}

/** The keyboard lifts the buttons off the dark hill and up into the sky. */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

/** The way out of the questions, straight to creating an account. */
export const SKIP_TO_SIGN_UP = en.frame.skipToSignUp;

export function JourneyFrame({ step, progress, title, subtitle, primary, secondary, onBack, answers, note, need, hint, onSkipToSignUp, children }: JourneyFrameProps) {
  const window = useWindowDimensions();
  const m = useMessages();
  const still = useMotionReduced();
  const typing = useKeyboardOpen();
  const page = useRef<ScrollViewInstance>(null);
  const reveal = useFocusedFieldInView(page);
  const { bottom } = useSafeAreaInsets();
  const layout = layoutFor(step, window.width, window.height, window.fontScale, PixelRatio.roundToNearestPixel, bottom);
  const look = useJourneyLook();
  const night = look === "night";
  const { ink, track } = journeyInk(look);
  const { count, label, done } = journeyProgress(progress, m);
  const titleSize = layout.compact ? 25 : step === 0 ? 39 : 31;
  const off = primary.disabled || primary.loading;
  // Only "Required" is marked; a step that can be skipped says so with its own Skip button.
  const mark = need === undefined ? NEED[JOURNEY_STEPS[step]] ?? null : need;

  return (
    <View style={[styles.screen, { backgroundColor: skyAt(step, look)[1] }]}>
      {/* iOS takes the status bar's colour from the screen; Android takes it from StatusBar. */}
      <Stack.Screen options={{ statusBarStyle: night ? "light" : "dark" }} />
      <StatusBar style={night ? "light" : "dark"} />
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Sky step={step} look={look} width={window.width} height={window.height} still={still} />
        <Mountain step={step} look={look} layout={layout} screenWidth={window.width} still={still} />
        <Ground step={step} night={night} layout={layout} screenWidth={window.width} still={still} answers={answers} />
        {layout.showFold ? <Fold step={step} layout={layout} screenWidth={window.width} still={still} /> : null}
      </View>

      <SafeAreaView style={styles.fill} edges={["top", "left", "right", "bottom"]}>
        <KeyboardAvoidingView style={styles.fill} behavior={keyboardBehavior}>
          <View style={styles.header}>
            {onBack ? (
              <Pressable accessibilityRole="button" accessibilityLabel={m.common.back} onPress={onBack} hitSlop={8} style={styles.back}>
                <Feather name="chevron-left" size={26} color={ink} />
              </Pressable>
            ) : <View style={styles.back} />}
            <View style={[styles.track, { backgroundColor: track }]} accessible accessibilityRole="progressbar" accessibilityLabel={`${label}${mark ? `, ${m.frame.requiredSpoken}` : ""}`}>
              <View style={[styles.done, { width: `${done * 100}%` }]} />
              <View style={[styles.knob, { left: `${done * 100}%` }]} />
            </View>
            {count ? <Text variant="caption" style={[styles.count, { color: ink }]}>{count}</Text> : null}
            <LookSwitch />
          </View>

          {/* The words arrive once the landscape has moved under them, so they are never read against the wrong sky. */}
          <Animated.View key={step} style={styles.fill} entering={still ? FadeIn.duration(200) : FadeIn.delay(step === 7 || step === 6 ? 450 : 250).duration(300)}>
            {/* While typing, extra room at the end lets the last field scroll clear of the button, with space below it. */}
            <ScrollView ref={page} style={styles.fill} contentContainerStyle={[styles.content, typing && { paddingBottom: NEXT_FIELD_ROOM }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {/* A tap on the page away from a field or button puts the keyboard away (number pads have no Return). */}
              <Pressable accessible={false} onPress={Keyboard.dismiss}>
              <RevealFocusedField.Provider value={reveal}>
              <Text accessibilityRole="header" style={[styles.title, { color: ink, fontSize: titleSize, lineHeight: Math.round(titleSize * 1.12) }]}>{title}</Text>
              {mark ? (
                <View style={[styles.mark, styles.markRequired]}>
                  <Text variant="caption" style={[styles.markText, { color: journey.onAmber }]}>{m.frame.required}</Text>
                </View>
              ) : null}
              {subtitle ? <Text style={[styles.sub, { color: ink }]}>{subtitle}</Text> : null}
              {children}
              </RevealFocusedField.Provider>
              </Pressable>
            </ScrollView>
          </Animated.View>

          {/* While typing, only the main button stays, so the form keeps the room; its off state still shows. */}
          <View style={[styles.footer, typing && styles.footerTyping]}>
            {typing ? null : note}
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={primary.label}
              accessibilityState={{ disabled: !!off, busy: !!primary.loading }}
              disabled={off}
              onPress={primary.onPress}
              style={(pressed) => [styles.go, { backgroundColor: off ? "rgba(194,97,12,0.34)" : pressed ? journey.amberPressed : journey.amber }]}
            >
              {primary.loading ? <ActivityIndicator color={journey.onAmber} /> : (
                <Text style={[styles.goLabel, { color: off ? "rgba(250,247,239,0.78)" : journey.onAmber }]}>{primary.label}</Text>
              )}
            </PressableScale>
            {/* The line is kept on steps that have a hint, so the buttons do not jump when it goes. */}
            {hint && !typing ? (
              <Text variant="caption" accessibilityLiveRegion="polite" style={[styles.hint, { color: journey.cream }]}>{primary.disabled && !primary.loading ? hint : " "}</Text>
            ) : null}
            {/* Under the main button, where a thumb already is. Beside the sign-in link on the welcome. */}
            {!typing && (secondary || onSkipToSignUp) ? (
              <View style={styles.links}>
                {onSkipToSignUp ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={m.frame.skipToSignUp} accessibilityHint={m.frame.skipToSignUpHint} onPress={onSkipToSignUp} style={styles.skip}>
                    <Text variant="label" style={[styles.skipIntroText, { color: journey.cream }]}>{m.frame.skipToSignUp}</Text>
                  </Pressable>
                ) : null}
                {secondary ? (
                  <Pressable accessibilityRole="button" onPress={secondary.onPress} style={styles.skip}>
                    {/* Cream on the dark foreground hill (it is hidden while the keyboard is up). */}
                    <Text variant="label" style={{ color: journey.cream }}>{secondary.label}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

/** Flip between day and night for now; the clock (day 06:00-17:59) sets it again at the next six. */
export function LookSwitch() {
  const look = useJourneyLook();
  const { ink } = journeyInk(look);
  const night = look === "night";
  const m = useMessages();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={m.frame.nightLook}
      accessibilityHint={night ? m.frame.toDay : m.frame.toNight}
      accessibilityState={{ checked: night }}
      onPress={() => setJourneyLook(night ? "day" : "night")}
      hitSlop={6}
      style={styles.look}
    >
      <Feather name={night ? "moon" : "sun"} size={20} color={ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  look: { width: 44, height: 44, marginRight: -10, alignItems: "center", justifyContent: "center" },
  screen: { flex: 1, overflow: "hidden" },
  fill: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 22, height: 46 },
  back: { width: 36, height: 44, marginLeft: -8, alignItems: "center", justifyContent: "center" },
  track: { flex: 1, height: 5, borderRadius: 5, marginRight: 9 },
  done: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 5, backgroundColor: journey.amber },
  knob: { position: "absolute", top: -4, width: 13, height: 13, marginLeft: -6.5, borderRadius: 7, backgroundColor: journey.amber },
  count: { fontVariant: ["tabular-nums"] },
  content: { paddingHorizontal: 28, paddingTop: 18, paddingBottom: 12 },
  title: { fontFamily: fonts.bold, letterSpacing: -0.8 },
  sub: { marginTop: 10, fontFamily: fonts.medium },
  mark: { alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, borderWidth: 1.5, borderColor: "transparent" },
  markRequired: { backgroundColor: journey.amber, borderColor: journey.amber },
  markText: { fontFamily: fonts.semibold, letterSpacing: 0.3 },
  hint: { marginTop: 6, textAlign: "center" },
  footer: { paddingHorizontal: 24, paddingBottom: 12, minHeight: 106, justifyContent: "flex-end", alignItems: "center", gap: 2 },
  footerTyping: { minHeight: 0, paddingTop: 6, paddingBottom: 8 },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 22 },
  skipIntroText: { fontFamily: fonts.semibold, textDecorationLine: "underline" },
  go: { alignSelf: "stretch", minHeight: 54, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingVertical: 12 },
  goLabel: { fontFamily: fonts.semibold, fontSize: 16 },
  skip: { minHeight: 44, justifyContent: "center" },
});

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { SegmentedControl, Text } from "@/components/ds";
import { useMotionPreferences } from "@/motion/preferences";
import { useMessages } from "@/i18n/messages";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { space } from "@/theme/tokens";

import type { AppExperience } from "../../../../web/shared/app-experience";
import { HandHint } from "./HandHint";

export type Look = "light" | "dark";

// Real screens of the two styles, with example figures.
const SCREENS = {
  classic: { light: require("../../../assets/experience/classic-light.jpg"), dark: require("../../../assets/experience/classic-dark.jpg") },
  express: { light: require("../../../assets/experience/minimal-light.jpg"), dark: require("../../../assets/experience/minimal-dark.jpg") },
};
const SCREEN_RATIO = 644 / 1400;

/** Each screen rests for HOLD_MS, then SWIPE_MS passes while the next takes its place. */
export const HOLD_MS = 8000;
export const SWIPE_MS = 2000;
/** A press this soon after a turn was aimed at the style shown before it. */
export const TURN_GRACE_MS = 1000;

type Role = "still" | "enter" | "leave";

/**
 * One phone in the stage. In the first half of a swipe the old one slides off to the side; in
 * the second the new one grows in from the middle.
 */
function SwipeFrame({ role, distance, testID, style, children }: { role: Role; distance: number; testID: string; style: StyleProp<ViewStyle>; children: ReactNode }) {
  const progress = useSharedValue(0);
  useLayoutEffect(() => {
    progress.set(0);
    if (role !== "still") progress.set(withTiming(1, { duration: SWIPE_MS, easing: Easing.linear }));
  }, [role, progress]);
  const moving = useAnimatedStyle(() => {
    const p = progress.get();
    if (role === "leave") {
      const t = Math.min(p / 0.5, 1);
      return { opacity: 1 - t * t, transform: [{ translateX: -distance * t * t }, { scale: 1 - 0.08 * t }] };
    }
    const t = role === "enter" ? Math.max((p - 0.45) / 0.55, 0) : 1;
    const eased = 1 - (1 - t) * (1 - t);
    return { opacity: eased, transform: [{ translateX: 0 }, { scale: 0.8 + 0.2 * eased }] };
  });
  return <Animated.View testID={testID} style={[style, moving]}>{children}</Animated.View>;
}

/**
 * Which style and theme the preview shows, and its turns: the other style, then the other
 * theme. Holding the phone pauses them. Once a style is picked it stays, so a turn never
 * undoes a choice; only the theme alternates, until a theme is picked too.
 */
export function useStyleCarousel(start: AppExperience, paused = false) {
  const { isDark } = useTheme();
  const [choice, setChoice] = useState<AppExperience>(start);
  // It starts as the app's theme and changes only the preview.
  const [look, setLook] = useState<Look>(isDark ? "dark" : "light");
  const [picked, setPicked] = useState(false);
  const [lookPicked, setLookPicked] = useState(false);
  const turnedAt = useRef(0);
  const [held, setHeld] = useState(false);
  const [triedHold, setTriedHold] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const reducedMotion = useReducedMotion();
  const appReducedMotion = useMotionPreferences().reduceMotion;
  const automatic = !screenReader && !reducedMotion && !appReducedMotion;
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => setScreenReader(!!on));
    const listener = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader);
    return () => listener?.remove();
  }, []);

  // The screen on its way out, kept drawn until the swipe is over.
  const key = `${choice}-${look}` as const;
  const [shown, setShown] = useState<`${AppExperience}-${Look}`>(key);
  const [leaving, setLeaving] = useState<`${AppExperience}-${Look}` | null>(null);
  if (shown !== key) {
    setShown(key);
    setLeaving(automatic ? shown : null);
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(null), SWIPE_MS);
    return () => clearTimeout(timer);
  }, [leaving, shown]);

  useEffect(() => {
    if (!automatic || held || paused || leaving || (picked && lookPicked)) return;
    const timer = setTimeout(() => {
      if (!picked) {
        turnedAt.current = Date.now();
        if (choice === "classic") return setChoice("express");
        setChoice("classic");
      }
      if (!lookPicked) setLook((current) => (current === "light" ? "dark" : "light"));
    }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [automatic, held, paused, leaving, picked, lookPicked, choice, look]);

  return {
    choice,
    look,
    /** The style to save when the start button is pressed, whose name turns with the preview. */
    aimedAt: (): AppExperience => {
      if (picked || Date.now() - turnedAt.current >= TURN_GRACE_MS) return choice;
      return choice === "classic" ? "express" : "classic";
    },
    /** Picking a theme keeps it: the preview stops switching between light and dark. */
    setLook: (value: Look) => {
      setLookPicked(true);
      setLook(value);
    },
    lookPicked,
    leaving,
    picked,
    held,
    triedHold,
    automatic,
    pick: (value: AppExperience) => {
      setPicked(true);
      setChoice(value);
    },
    hold: () => {
      setHeld(true);
      setTriedHold(true);
    },
    release: () => setHeld(false),
    /** A hold that only keeps still, such as a finger on the start button. */
    pause: () => setHeld(true),
  };
}

export type StyleCarouselState = ReturnType<typeof useStyleCarousel>;

/** The phone showing the current screen, with the Light / Dark switch under it. */
export function StylePhone({ carousel, heightShare, showHint }: { carousel: StyleCarouselState; heightShare: number; showHint: boolean }) {
  const styles = useStyles();
  const { height, width } = useWindowDimensions();
  const { choice, look, leaving } = carousel;
  const words = useMessages().insights.appStyle;
  const t = words.chooser;
  const themes = [
    { value: "light", label: t.light },
    { value: "dark", label: t.dark },
  ] as const;
  const phoneHeight = Math.max(280, Math.round(height * heightShare));
  const size = { height: phoneHeight, width: phoneHeight * SCREEN_RATIO };
  const current = `${choice}-${look}` as const;
  return (
    <>
      <View style={styles.stage}>
        <Pressable testID="style-preview" accessible={false} onPressIn={carousel.hold} onPressOut={carousel.release} style={size}>
          {(leaving ? [leaving, current] : [current]).map((key) => {
            const [style, theme] = key.split("-") as [AppExperience, Look];
            const now = key === current;
            return (
              // Keyed by screen, so the one on show is the same view that later swipes away.
              <SwipeFrame
                key={key}
                role={!leaving ? "still" : now ? "enter" : "leave"}
                distance={width * 0.8}
                testID={now ? "style-frame" : "style-frame-leaving"}
                style={styles.frame}
              >
                <Animated.Image
                  testID={now ? `style-preview-${style}` : undefined}
                  source={SCREENS[style][theme]}
                  style={styles.screenshot}
                  resizeMode="cover"
                  accessible={now}
                  accessibilityRole="image"
                  accessibilityLabel={now ? t.example(style === "express" ? words.minimal : words.classic, theme) : undefined}
                />
              </SwipeFrame>
            );
          })}
        </Pressable>
        {showHint ? <HandHint gesture="hold" label={t.holdHint} onDark={look === "dark"} style={[styles.holdHint, { top: phoneHeight * 0.52 }]} /> : null}
      </View>
      <View style={styles.themes}>
        <SegmentedControl label={t.previewTheme} options={themes} value={look} onChange={carousel.setLook} inverse compact />
      </View>
    </>
  );
}

/** The same preview for Appearance, to look again any time. The Experience switch above it does the choosing. */
export function StylePreviewPanel({ start }: { start: AppExperience }) {
  const styles = useStyles();
  const carousel = useStyleCarousel(start);
  const words = useMessages().insights.appStyle;
  const name = carousel.choice === "express" ? words.minimal : words.classic;
  return (
    <View style={styles.panel}>
      <Text variant="label" color="textSecondary" style={styles.caption}>
        {carousel.automatic ? words.chooser.holdToPause : ""}{words.chooser.showing(name)}
      </Text>
      <StylePhone carousel={carousel} heightShare={0.42} showHint={carousel.automatic && !carousel.held && !carousel.triedHold && !carousel.leaving} />
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    stage: { alignSelf: "center" },
    frame: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 32, borderWidth: 6, borderColor: colors.borderStrong, overflow: "hidden" },
    screenshot: { width: "100%", height: "100%" },
    holdHint: { alignSelf: "center" },
    themes: { alignSelf: "center", width: 150 },
    panel: { gap: space[3], paddingHorizontal: space[2], paddingVertical: space[3] },
    caption: { textAlign: "center" },
  }),
);

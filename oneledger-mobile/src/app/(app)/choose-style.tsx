import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, SegmentedControl, Text } from "@/components/ds";
import { HandHint } from "@/features/app-experience/HandHint";
import { hideDiscovery, recordDiscovery } from "@/features/app-experience/discovery";
import { saveAccountExperience, useExperienceSnapshot } from "@/features/app-experience/store";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import type { AppExperience } from "../../../../web/shared/app-experience";

const STYLES = [
  { value: "classic", label: "Classic" },
  { value: "express", label: "Minimal" },
] as const;

const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

// Real screens of the two styles, with example figures.
const SCREENS = {
  classic: { light: require("../../../assets/experience/classic-light.jpg"), dark: require("../../../assets/experience/classic-dark.jpg") },
  express: { light: require("../../../assets/experience/minimal-light.jpg"), dark: require("../../../assets/experience/minimal-dark.jpg") },
};
const SCREEN_RATIO = 644 / 1400;
const ROTATE_MS = 5000;

const POINTS = {
  classic: ["Opens on Home, with your balance and plans", "Every tool one tap away", "Five tabs: Home, Transactions, Pay, Plan, More"],
  express: ["Opens ready to pay: recent people first", "Black and white, one floating Pay button", "Three tabs: Home, Activity, More"],
};

export default function ChooseStyleScreen() {
  const styles = useStyles();
  const { colors, isDark } = useTheme();
  const userId = useSessionUserId();
  const { saving, error } = useExperienceSnapshot();
  const [choice, setChoice] = useState<AppExperience>("classic");
  const [failed, setFailed] = useState(false);
  // Which theme the preview shows. It starts as the app's and changes only the preview.
  const [look, setLook] = useState<"light" | "dark">(isDark ? "dark" : "light");
  // The preview turns by itself: the other style, then the other theme. Holding it pauses.
  // Once a style is tapped it stays, so the turns never undo a choice; only the theme alternates.
  const [picked, setPicked] = useState(false);
  const [held, setHeld] = useState(false);
  const [triedHold, setTriedHold] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const reducedMotion = useReducedMotion();
  const automatic = !screenReader && !reducedMotion;
  const rotating = automatic && !held && !saving && !failed;
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => setScreenReader(!!on));
    const listener = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader);
    return () => listener?.remove();
  }, []);
  useEffect(() => {
    if (!rotating) return;
    // Restarts after every change, so a tap on either switch gets the full time.
    const timer = setTimeout(() => {
      if (!picked) {
        if (choice === "classic") return setChoice("express");
        setChoice("classic");
      }
      setLook((current) => (current === "light" ? "dark" : "light"));
    }, ROTATE_MS);
    return () => clearTimeout(timer);
  }, [rotating, picked, choice, look]);
  const pick = (value: AppExperience) => {
    setPicked(true);
    setChoice(value);
  };
  // The hand acts out what hasn't been tried yet, one gesture per turn.
  const toShow = [...(triedHold ? [] : ["hold" as const]), ...(picked ? [] : ["tap" as const])];
  const hint = automatic && !held && !failed ? toShow[choice === "classic" ? 0 : toShow.length - 1] : undefined;
  const { height } = useWindowDimensions();
  const previewHeight = Math.max(280, Math.round(height * 0.418));
  const name = choice === "express" ? "Minimal" : "Classic";

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };
  async function start() {
    if (!userId) return close();
    if (!(await saveAccountExperience(userId, choice))) return setFailed(true);
    hideDiscovery("announcement");
    hideDiscovery("settings");
    void recordDiscovery(userId, "completed");
    close();
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.banner}>
          <Feather name="smartphone" size={22} color={colors.textPrimary} />
          <View style={styles.flex}>
            <Text variant="bodyStrong" accessibilityRole="header">How should OneLedger look?</Text>
            <Text variant="label" color="textSecondary">{automatic ? "Hold the preview to pause it. " : ""}You can change this later in Appearance.</Text>
          </View>
        </View>
        <View style={styles.styleSwitch}>
          <Text variant="label" style={styles.prompt}>Tap one to choose your experience</Text>
          <SegmentedControl label="App style" options={STYLES} value={choice} onChange={pick} onReselect={pick} disabled={saving} compact />
          {hint === "tap" ? <HandHint gesture="tap" label="Tap to choose" onDark={look === "dark"} style={styles.tapHint} /> : null}
        </View>
        <View style={styles.preview}>
          <Pressable
            testID="style-preview"
            accessible={false}
            onPressIn={() => { setHeld(true); setTriedHold(true); }}
            onPressOut={() => setHeld(false)}
            style={[styles.frame, { height: previewHeight, width: previewHeight * SCREEN_RATIO }]}
          >
            {/* All four are mounted, so a change is a cross-fade with nothing left to load. */}
            {STYLES.flatMap((style) => THEMES.map((theme) => {
              const shown = style.value === choice && theme.value === look;
              return (
                <Animated.Image
                  key={`${style.value}-${theme.value}`}
                  testID={shown ? `style-preview-${choice}` : undefined}
                  source={SCREENS[style.value][theme.value]}
                  style={[styles.screenshot, { opacity: shown ? 1 : 0, transitionProperty: "opacity", transitionDuration: 300 }]}
                  resizeMode="cover"
                  accessible={shown}
                  accessibilityRole="image"
                  accessibilityLabel={shown ? `Example of the ${name} home screen, ${look} theme` : undefined}
                />
              );
            }))}
          </Pressable>
          {hint === "hold" ? <HandHint gesture="hold" label="Hold to pause" onDark={look === "dark"} style={[styles.holdHint, { top: previewHeight * 0.52 }]} /> : null}
        </View>
        <View style={styles.themes}>
          <SegmentedControl label="Preview theme" options={THEMES} value={look} onChange={setLook} inverse compact />
        </View>
        <View style={styles.points}>
          {POINTS[choice].map((point) => (
            <Text key={point} variant="label" color="textSecondary">•  {point}</Text>
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer} onTouchStart={() => setHeld(true)} onTouchEnd={() => setHeld(false)} onTouchCancel={() => setHeld(false)}>
        {failed && error ? <Text variant="label" color="danger" accessibilityRole="alert">{error}</Text> : null}
        <Button label={`Start with ${name}`} onPress={() => void start()} loading={saving} fullWidth />
        {failed ? <Button label="Continue for now" variant="ghost" onPress={close} /> : null}
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    body: { padding: space[4], gap: space[3] },
    banner: { flexDirection: "row", gap: space[3], padding: space[4], borderRadius: radii.card, borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surface },
    flex: { flex: 1, gap: space[1] },
    frame: { alignSelf: "center", borderRadius: 32, borderWidth: 6, borderColor: colors.borderStrong, overflow: "hidden" },
    screenshot: { position: "absolute", width: "100%", height: "100%" },
    styleSwitch: { alignSelf: "center", width: 260, gap: space[1], zIndex: 1 },
    tapHint: { top: 40, right: 24 },
    preview: { alignSelf: "center" },
    holdHint: { alignSelf: "center" },
    prompt: { textAlign: "center" },
    themes: { alignSelf: "center", width: 150 },
    points: { gap: space[1] },
    footer: { padding: space[4], paddingTop: space[2], gap: space[2] },
  }),
);

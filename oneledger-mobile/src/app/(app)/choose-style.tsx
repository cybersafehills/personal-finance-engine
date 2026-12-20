import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useState } from "react";
import { Image, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, SegmentedControl, Text } from "@/components/ds";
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
  const { height } = useWindowDimensions();
  const previewHeight = Math.max(300, Math.round(height * 0.43));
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
            <Text variant="label" color="textSecondary">Try both below. You can switch any time in Appearance, or by holding the theme button.</Text>
          </View>
        </View>
        <SegmentedControl label="App style" options={STYLES} value={choice} onChange={setChoice} disabled={saving} />
        <View style={[styles.frame, { height: previewHeight, width: previewHeight * SCREEN_RATIO }]}>
          <Image
            testID={`style-preview-${choice}`}
            source={SCREENS[choice][look]}
            style={styles.screenshot}
            resizeMode="cover"
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Example of the ${name} home screen, ${look} theme`}
          />
        </View>
        <View style={styles.themes}>
          <SegmentedControl label="Preview theme" options={THEMES} value={look} onChange={setLook} />
        </View>
        <View style={styles.points}>
          {POINTS[choice].map((point) => (
            <Text key={point} variant="label" color="textSecondary">•  {point}</Text>
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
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
    screenshot: { width: "100%", height: "100%" },
    themes: { alignSelf: "center", width: 220 },
    points: { gap: space[1] },
    footer: { padding: space[4], paddingTop: space[2], gap: space[2] },
  }),
);

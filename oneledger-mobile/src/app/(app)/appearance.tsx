import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Card, Text } from "@/components/ds";
import { MenuGroup, MenuRow, MenuScreen } from "@/features/settings/MenuUI";
import { setMotionPreference, useMotionPreferences } from "@/motion/preferences";
import { THEME_PREFERENCES } from "@/theme/preference";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { AppStyleSwitch } from "@/features/app-experience/AppStyleSwitch";
import { StylePreviewPanel } from "@/features/app-experience/StyleCarousel";
import { useAppExperience } from "@/features/app-experience/ExperienceLaunch";
import { APP_EXPERIENCE_COPY } from "../../../../web/shared/app-experience";

// Appearance: Automatic (follows the phone, including its automatic switch at
// night), Light or Dark. Kept on this phone. A small preview shows what is drawn now.
export default function Appearance() {
  const { preference, setPreference, scheme, colors } = useTheme();
  const styles = useStyles();
  const motion = useMotionPreferences();
  const experience = useAppExperience();
  return (
    <MenuScreen title="Appearance" subtitle="Choose how OneLedger looks on this phone.">
      {/* Separate from the theme: changing one never changes the other. */}
      {/* Classic / Minimal first, with the detailed "where it opens" choice under it. */}
      {experience.featureEnabled ? (
        <AppStyleSwitch footer={APP_EXPERIENCE_COPY.settingIntro}>
          <StylePreviewPanel start={experience.selected} />
          {experience.payAvailable ? <MenuRow
            role="link"
            icon={experience.selected === "express" ? "zap" : "home"}
            label="Where OneLedger opens"
            value={`${APP_EXPERIENCE_COPY.options[experience.selected].label}${experience.source === "device" ? " (this phone)" : ""}`}
            valueBelow
            onPress={() => router.push("/app-experience")}
          /> : null}
        </AppStyleSwitch>
      ) : null}
      <MenuGroup title="Theme" footer="Automatic follows your phone's own Light / Dark setting, including when it switches at night.">
        {THEME_PREFERENCES.map((option) => (
          <MenuRow
            key={option.id}
            label={option.label}
            icon={option.id === "system" ? "monitor" : option.id === "dark" ? "moon" : "sun"}
            role="radio"
            selected={preference === option.id}
            a11yLabel={`${option.label}${preference === option.id ? ", selected" : ""}`}
            onPress={() => setPreference(option.id)}
          />
        ))}
      </MenuGroup>

      <Card style={styles.preview} accessibilityLabel={`Preview, showing the ${scheme} appearance`}>
        <Text variant="caption" color="textMuted">
          Now showing
        </Text>
        <Text variant="heading">{scheme === "dark" ? "Dark" : "Light"}</Text>
        <View style={styles.swatches}>
          <View style={[styles.swatch, { backgroundColor: colors.accentSolid }]} />
          <View style={[styles.swatch, { backgroundColor: colors.moneyPositiveSolid }]} />
          <View style={[styles.swatch, { backgroundColor: colors.moneyRequestSolid }]} />
          <View style={[styles.swatch, { backgroundColor: colors.ekashSolid }]} />
        </View>
      </Card>

      <MenuGroup title="Motion and feedback" footer="Your phone's own reduce motion and haptics settings always apply. Reduce motion covers the app's own animations; a few navigation and payment-launcher transitions follow only your phone's setting.">
        <MenuRow label="Reduce motion" icon="wind" toggle={motion.reduceMotion} onToggle={(v) => setMotionPreference("reduceMotion", v)} />
        <MenuRow label="Haptic feedback" icon="smartphone" toggle={motion.haptics} onToggle={(v) => setMotionPreference("haptics", v)} />
        <MenuRow label="Celebrations" icon="award" toggle={motion.celebrations} onToggle={(v) => setMotionPreference("celebrations", v)} />
      </MenuGroup>
      {__DEV__ ? (
        <MenuGroup title="Development">
          <MenuRow label="Motion Lab" icon="activity" onPress={() => router.push("/motion-lab")} />
        </MenuGroup>
      ) : null}
    </MenuScreen>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    preview: { gap: space[2] },
    swatches: { flexDirection: "row", gap: space[2] },
    swatch: { width: 28, height: 28, borderRadius: radii.pill, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.borderStrong },
  }),
);

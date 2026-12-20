import { useMessages } from "@/i18n/messages";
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

// Appearance: Automatic (follows the phone, including its automatic switch at
// night), Light or Dark. Kept on this phone. A small preview shows what is drawn now.
export default function Appearance() {
  const { preference, setPreference, scheme, colors } = useTheme();
  const styles = useStyles();
  const motion = useMotionPreferences();
  const experience = useAppExperience();
  const words = useMessages().insights;
  const t = words.appearance;
  const copy = words.experience;
  return (
    <MenuScreen title={t.title} anchor="Appearance" subtitle={t.subtitle}>
      {/* Separate from the theme: changing one never changes the other. */}
      {/* Classic / Minimal first, with the detailed "where it opens" choice under it. */}
      {experience.featureEnabled ? (
        <AppStyleSwitch footer={copy.settingIntro}>
          <StylePreviewPanel start={experience.selected} />
          {experience.payAvailable ? <MenuRow
            role="link"
            icon={experience.selected === "express" ? "zap" : "home"}
            label={t.opensWhere}
            value={`${copy.options[experience.selected].label}${experience.source === "device" ? t.thisPhone : ""}`}
            valueBelow
            onPress={() => router.push("/app-experience")}
          /> : null}
        </AppStyleSwitch>
      ) : null}
      <MenuGroup title={t.theme} footer={t.themeFooter}>
        {THEME_PREFERENCES.map((option) => (
          <MenuRow
            key={option.id}
            label={t.themes[option.id]}
            icon={option.id === "system" ? "monitor" : option.id === "dark" ? "moon" : "sun"}
            role="radio"
            selected={preference === option.id}
            a11yLabel={preference === option.id ? t.themeSelected(t.themes[option.id]) : t.themes[option.id]}
            onPress={() => setPreference(option.id)}
          />
        ))}
      </MenuGroup>

      <Card style={styles.preview} accessibilityLabel={t.previewA11y(scheme)}>
        <Text variant="caption" color="textMuted">
          {t.nowShowing}
        </Text>
        <Text variant="heading">{scheme === "dark" ? t.themes.dark : t.themes.light}</Text>
        <View style={styles.swatches}>
          <View style={[styles.swatch, { backgroundColor: colors.accentSolid }]} />
          <View style={[styles.swatch, { backgroundColor: colors.moneyPositiveSolid }]} />
          <View style={[styles.swatch, { backgroundColor: colors.moneyRequestSolid }]} />
          <View style={[styles.swatch, { backgroundColor: colors.ekashSolid }]} />
        </View>
      </Card>

      <MenuGroup title={t.motion} footer={t.motionFooter}>
        <MenuRow label={t.reduceMotion} icon="wind" toggle={motion.reduceMotion} onToggle={(v) => setMotionPreference("reduceMotion", v)} />
        <MenuRow label={t.haptics} icon="smartphone" toggle={motion.haptics} onToggle={(v) => setMotionPreference("haptics", v)} />
        <MenuRow label={t.celebrations} icon="award" toggle={motion.celebrations} onToggle={(v) => setMotionPreference("celebrations", v)} />
      </MenuGroup>
      {__DEV__ ? (
        <MenuGroup title={t.development}>
          <MenuRow label={t.motionLab} icon="activity" onPress={() => router.push("/motion-lab")} />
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

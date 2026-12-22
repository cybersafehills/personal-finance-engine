import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, SegmentedControl, Text } from "@/components/ds";
import { HandHint } from "./HandHint";
import { hideDiscovery, recordDiscovery } from "./discovery";
import { saveAccountExperience, useExperienceSnapshot } from "./store";
import { StylePhone, useStyleCarousel } from "./StyleCarousel";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useMessages } from "@/i18n/messages";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

/**
 * "How should OneLedger look?": Classic or Minimal, and light or dark. Asked during setup, before
 * the plans, and once from Home for an account that was never asked (stylePicker.ts).
 */
export function ChooseStyle({ onDone, onBack }: { onDone(): void; /** During setup there is a step before this one. */ onBack?(): void }) {
  const styles = useStyles();
  const { colors, setPreference } = useTheme();
  const { common, insights } = useMessages();
  const words = insights.appStyle;
  const t = words.chooser;
  const STYLES = [
    { value: "classic", label: words.classic },
    { value: "express", label: words.minimal },
  ] as const;
  const POINTS = { classic: t.classicPoints, express: t.minimalPoints };
  const userId = useSessionUserId();
  const { saving, error } = useExperienceSnapshot();
  const [failed, setFailed] = useState(false);
  const carousel = useStyleCarousel("classic", saving || failed);
  const { choice, look, picked, held, triedHold, automatic, leaving, pick } = carousel;
  // The hand acts out what hasn't been tried yet, one gesture per turn.
  const toShow = [...(triedHold ? [] : ["hold" as const]), ...(picked ? [] : ["tap" as const])];
  const hint = automatic && !held && !failed && !leaving ? toShow[choice === "classic" ? 0 : toShow.length - 1] : undefined;
  const name = choice === "express" ? words.minimal : words.classic;

  async function start() {
    if (!userId) return onDone();
    if (!(await saveAccountExperience(userId, carousel.aimedAt()))) return setFailed(true);
    // Only a theme they tapped is saved; the preview changes by itself.
    if (carousel.lookPicked) setPreference(look);
    hideDiscovery("announcement");
    hideDiscovery("settings");
    void recordDiscovery(userId, "completed");
    onDone();
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body}>
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel={common.back} disabled={saving} onPress={onBack} style={styles.back}>
            <Feather name="arrow-left" size={22} color={colors.textPrimary} />
          </Pressable>
        ) : null}
        <View style={styles.banner}>
          <Feather name="smartphone" size={22} color={colors.textPrimary} />
          <View style={styles.flex}>
            <Text variant="bodyStrong" accessibilityRole="header">{t.title}</Text>
            <Text variant="label" color="textSecondary">{automatic ? t.holdToPause : ""}{t.changeLater}</Text>
          </View>
        </View>
        <View style={styles.styleSwitch}>
          <Text variant="label" style={styles.prompt}>{t.prompt}</Text>
          <SegmentedControl label={words.switchLabel} options={STYLES} value={choice} onChange={pick} onReselect={pick} disabled={saving} compact />
          {hint === "tap" ? <HandHint gesture="tap" label={t.tapHint} onDark={look === "dark"} style={styles.tapHint} /> : null}
        </View>
        <StylePhone carousel={carousel} heightShare={0.418} showHint={hint === "hold"} />
        <Text variant="caption" color="textMuted" style={styles.prompt}>{t.themePrompt}</Text>
        <View style={styles.points}>
          {POINTS[choice].map((point) => (
            <Text key={point} variant="label" color="textSecondary">•  {point}</Text>
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer} onTouchStart={carousel.pause} onTouchEnd={carousel.release} onTouchCancel={carousel.release}>
        {failed && error ? <Text variant="label" color="danger" accessibilityRole="alert">{error}</Text> : null}
        <Button label={t.start(name)} onPress={() => void start()} loading={saving} fullWidth />
        {failed ? <Button label={t.continueForNow} variant="ghost" onPress={onDone} /> : null}
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    body: { padding: space[4], gap: space[3] },
    back: { width: 44, height: 44, marginLeft: -space[2], alignItems: "center", justifyContent: "center" },
    banner: { flexDirection: "row", gap: space[3], padding: space[4], borderRadius: radii.card, borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surface },
    flex: { flex: 1, gap: space[1] },
    styleSwitch: { alignSelf: "center", width: 260, gap: space[1], zIndex: 1 },
    tapHint: { top: 40, right: 24 },
    prompt: { textAlign: "center" },
    points: { gap: space[1] },
    footer: { padding: space[4], paddingTop: space[2], gap: space[2] },
  }),
);

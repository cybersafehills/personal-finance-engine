import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, SegmentedControl, Text } from "@/components/ds";
import { HandHint } from "@/features/app-experience/HandHint";
import { hideDiscovery, recordDiscovery } from "@/features/app-experience/discovery";
import { saveAccountExperience, useExperienceSnapshot } from "@/features/app-experience/store";
import { StylePhone, useStyleCarousel } from "@/features/app-experience/StyleCarousel";
import { useSessionUserId } from "@/features/auth/SessionProvider";
import { useMessages } from "@/i18n/messages";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

export default function ChooseStyleScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const words = useMessages().insights.appStyle;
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
        <View style={styles.points}>
          {POINTS[choice].map((point) => (
            <Text key={point} variant="label" color="textSecondary">•  {point}</Text>
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer} onTouchStart={carousel.pause} onTouchEnd={carousel.release} onTouchCancel={carousel.release}>
        {failed && error ? <Text variant="label" color="danger" accessibilityRole="alert">{error}</Text> : null}
        <Button label={t.start(name)} onPress={() => void start()} loading={saving} fullWidth />
        {failed ? <Button label={t.continueForNow} variant="ghost" onPress={close} /> : null}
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
    styleSwitch: { alignSelf: "center", width: 260, gap: space[1], zIndex: 1 },
    tapHint: { top: 40, right: 24 },
    prompt: { textAlign: "center" },
    points: { gap: space[1] },
    footer: { padding: space[4], paddingTop: space[2], gap: space[2] },
  }),
);

import { useMessages } from "@/i18n/messages";
import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Button, Card, Text } from "@/components/ds";
import { useSession } from "@/features/auth/SessionProvider";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { hitSlopFor, CONTROL_HEIGHT, space } from "@/theme/tokens";

import { discoveryEligible, type DiscoverySurface } from "../../../../web/shared/app-experience";
import { decideDiscovery, hideDiscovery, recordDiscovery, useDiscovery } from "./discovery";
import { useAppExperience } from "./ExperienceLaunch";
import { useExperienceSnapshot } from "./store";

/**
 * The App Experience introduction, as an inline card (never a blocking modal):
 *  - "announcement" on Home: shown once.
 *  - "settings" at the top of Settings: a single later reminder for someone who
 *    said "Maybe later", or a first introduction for someone who never saw it.
 * Both lead to the real setting. Dismissal is remembered on every device.
 */
export function ExperienceDiscoveryCard({ surface }: { surface: DiscoverySurface }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const words = useMessages().insights;
  const COPY = words.experience;
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const discovery = useDiscovery();
  const snap = useExperienceSnapshot();
  const experience = useAppExperience();
  const ready = !!userId && discovery.loaded && discovery.userId === userId && snap.loaded && snap.userId === userId;
  const decision = discovery.decisions[surface];
  const { featureEnabled, payAvailable } = experience;
  const alreadyChosen = snap.account !== null || snap.device !== "account";

  useEffect(() => {
    if (!ready || !userId || decision) return;
    const eligible = discoveryEligible(surface, discovery.record, { featureEnabled, payAvailable, alreadyChosen, busy: false, now: Date.now() });
    decideDiscovery(userId, surface, eligible);
  }, [ready, userId, decision, surface, discovery.record, featureEnabled, payAvailable, alreadyChosen]);

  if (decision !== "shown" || !userId) return null;

  const explore = () => {
    hideDiscovery(surface);
    // "completed" is recorded when a choice is saved; opening the setting is enough to stop reminders.
    void recordDiscovery(userId, "dismissed");
    router.push("/app-experience");
  };
  const later = () => {
    hideDiscovery(surface);
    void recordDiscovery(userId, surface === "announcement" ? "deferred" : "dismissed");
  };
  const copy = surface === "announcement" ? COPY.announcement : COPY.settingsCard;

  return (
    <Card style={styles.card} accessibilityRole="summary">
      <View style={styles.head}>
        <Feather name="sliders" size={18} color={colors.accent} />
        <Text variant="bodyStrong" accessibilityRole="header" style={styles.flex}>
          {copy.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.experienceScreen.dismiss}
          hitSlop={hitSlopFor(CONTROL_HEIGHT.sm)}
          onPress={() => {
            hideDiscovery(surface);
            void recordDiscovery(userId, "dismissed");
          }}
        >
          <Feather name="x" size={18} color={colors.textMuted} />
        </Pressable>
      </View>
      <Text color="textSecondary">{copy.body}</Text>
      <View style={styles.actions}>
        <Button size="sm" label={surface === "announcement" ? COPY.announcement.primary : COPY.settingsCard.action} onPress={explore} />
        {surface === "announcement" ? <Button size="sm" variant="secondary" label={COPY.announcement.secondary} onPress={later} /> : null}
      </View>
    </Card>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    card: { gap: space[2] },
    head: { flexDirection: "row", alignItems: "center", gap: space[2] },
    flex: { flex: 1 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  }),
);

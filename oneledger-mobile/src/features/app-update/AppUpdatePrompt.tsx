import * as Linking from "expo-linking";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { useAppUpdate } from "./useAppUpdate";

/**
 * Asks the person to update the app from the store (GET /api/mobile/app-version).
 *   - required: covers the app with no way past it but Update (Android back does nothing).
 *   - optional: a card with Update and Later; Later is remembered until a newer build ships.
 * `visible` lets the root hold it back while the app lock is in front.
 */
export function AppUpdatePrompt({ visible }: { visible: boolean }) {
  const { decision, later } = useAppUpdate();
  const t = useMessages().account.appUpdate;
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  if (!visible || decision.kind === "none") return null;
  const openStore = () => {
    Linking.openURL(decision.storeUrl).catch(() => undefined);
  };

  if (decision.kind === "required") {
    return (
      <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => undefined}>
        <View style={[styles.cover, { paddingTop: insets.top + space[6], paddingBottom: insets.bottom + space[6] }]}>
          <View style={styles.body}>
            <Text variant="title" accessibilityRole="header">{t.requiredTitle}</Text>
            <Text color="textSecondary">{t.requiredBody}</Text>
          </View>
          <Button label={t.update} fullWidth onPress={openStore} />
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={later}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={t.later} onPress={later} />
        <View style={styles.card} accessibilityViewIsModal>
          <Text variant="heading" accessibilityRole="header">{t.optionalTitle}</Text>
          <Text color="textSecondary">{t.optionalBody}</Text>
          <View style={styles.actions}>
            <Button label={t.update} fullWidth onPress={openStore} />
            <Button label={t.later} variant="ghost" fullWidth onPress={later} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  cover: { flex: 1, backgroundColor: colors.background, paddingHorizontal: space[6], justifyContent: "space-between" },
  body: { flex: 1, justifyContent: "center", gap: space[3] },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", padding: space[6] },
  card: { backgroundColor: colors.surface, borderRadius: radii.card, padding: space[6], gap: space[3] },
  actions: { gap: space[2], marginTop: space[2] },
}));

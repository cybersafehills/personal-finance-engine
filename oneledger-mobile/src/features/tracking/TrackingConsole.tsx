import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Platform, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { captureSupported, getCaptureHealth } from "@/features/capture/capture";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { useTrackingDevice } from "@/features/ios-shortcuts/IosStatusCard";
import { useQuery } from "@/hooks/useQuery";
import { withAlpha } from "@/theme/alpha";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { androidConsoleModel, iosConsoleModel, WEB_CONSOLE, type ConsoleModel } from "./model";

/**
 * Automatic Tracking, set apart from the plain list below it: a solid card at
 * the very top of More with the live status in one word, one sentence and the
 * one button that matters. The whole card opens the setup or status screen.
 */
export function TrackingConsole() {
  if (captureSupported) return <AndroidConsole />;
  if (Platform.OS === "ios") return <IosConsole />;
  return <ConsoleCard model={WEB_CONSOLE} />;
}

function IosConsole() {
  const { data, error, loading } = useTrackingDevice();
  return <ConsoleCard model={iosConsoleModel(loading ? null : data, !!error)} />;
}

function AndroidConsole() {
  const { data, error, loading } = useQuery(getCaptureHealth);
  return <ConsoleCard model={androidConsoleModel(loading ? null : data, !!error)} />;
}

export function ConsoleCard({ model }: { model: ConsoleModel }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const dot = model.tone === "positive" ? colors.moneyPositive : model.tone === "attention" ? colors.attention : withAlpha(colors.onSolid, 0.6);
  return (
    <GuideAnchor id="recording" follow={() => router.push(model.route)}>
      <PressableScale
        accessibilityRole="link"
        accessibilityLabel="Automatic Tracking"
        accessibilityHint={`${model.status}. ${model.detail}`}
        onPress={() => router.push(model.route)}
        style={() => [styles.card]}
      >
        <View style={styles.top}>
          <View style={styles.icon}><Feather name="zap" size={20} color={colors.onSolid} /></View>
          <View style={styles.pill}>
            <View style={[styles.dot, { backgroundColor: dot }]} />
            <Text variant="caption" color="onSolid">{model.status}</Text>
          </View>
        </View>
        <View style={styles.copy}>
          <Text variant="heading" color="onSolid">Automatic Tracking</Text>
          <Text variant="label" style={styles.detail}>{model.detail}</Text>
        </View>
        <View style={styles.action}>
          <Text variant="bodyStrong" color="accent">{model.action}</Text>
          <Feather name="arrow-right" size={16} color={colors.accent} />
        </View>
      </PressableScale>
    </GuideAnchor>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  card: {
    gap: space[3],
    padding: space[4],
    borderRadius: radii.card,
    borderCurve: "continuous",
    backgroundColor: colors.accentSolid,
  },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: withAlpha(colors.onSolid, 0.18),
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: space[2],
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.onSolid, 0.18),
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  copy: { gap: 2 },
  detail: { color: withAlpha(colors.onSolid, 0.85) },
  action: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    minHeight: 44,
    paddingHorizontal: space[4],
    borderRadius: radii.pill,
    backgroundColor: colors.onSolid,
  },
}));

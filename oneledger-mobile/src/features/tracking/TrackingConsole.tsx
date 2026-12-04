import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Platform, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { captureSupported, getCaptureHealth } from "@/features/capture/capture";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { useTrackingDevice } from "@/features/ios-shortcuts/IosStatusCard";
import { useQuery } from "@/hooks/useQuery";
import { withAlpha } from "@/theme/alpha";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { withTimeout } from "@/lib/with-timeout";

import { androidConsoleModel, iosConsoleModel, WEB_CONSOLE, type ConsoleModel } from "./model";

/**
 * Automatic Tracking in More: one row, the same size and shape as its
 * neighbours, set apart only by a blended blue-to-green fill. It shows the live
 * status and opens the setup or status screen.
 */
export function TrackingConsole() {
  if (captureSupported) return <AndroidConsole />;
  if (Platform.OS === "ios") return <IosConsole />;
  if (Platform.OS === "android") return <ConsoleCard model={{ tone: "neutral", status: "Not available", detail: "This preview can't record money messages.", action: "Open", cta: false, route: "/capture" }} />;
  return <ConsoleCard model={WEB_CONSOLE} />;
}

function IosConsole() {
  const { data, error, loading } = useTrackingDevice();
  return <ConsoleCard model={iosConsoleModel(loading ? null : data, !!error)} />;
}

function AndroidConsole() {
  const { data, error, loading } = useQuery(loadAndroidHealth, { refreshIntervalMs: 30_000 });
  return <ConsoleCard model={androidConsoleModel(loading ? null : data, !!error)} />;
}

async function loadAndroidHealth() {
  const health = await withTimeout(() => getCaptureHealth());
  if (!health) throw new Error("Tracking status unavailable");
  return health;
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
        style={() => [styles.row]}
      >
        <Svg style={StyleSheet.absoluteFill} viewBox="0 0 1 1" preserveAspectRatio="none" pointerEvents="none">
          <Defs>
            <LinearGradient id="trackingFusion" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={colors.accentSolid} />
              <Stop offset="1" stopColor={colors.moneyPositiveSolid} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="1" height="1" fill="url(#trackingFusion)" />
        </Svg>
        <View style={styles.icon}><Feather name="zap" size={18} color={colors.onSolid} /></View>
        <View style={styles.copy}>
          <Text variant="bodyStrong" color="onSolid" style={styles.title}>Automatic Tracking</Text>
          <Text variant="caption" style={styles.detail}>{model.detail}</Text>
        </View>
        <View style={styles.pill}>
          {model.cta ? null : <View style={[styles.dot, { backgroundColor: dot }]} />}
          <Text variant="caption" color="onSolid" numberOfLines={1}>{model.cta ? model.action : model.status}</Text>
        </View>
        <Feather name="chevron-right" size={16} color={withAlpha(colors.onSolid, 0.8)} />
      </PressableScale>
    </GuideAnchor>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 56,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: radii.card,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: colors.accentSolid,
  },
  icon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: withAlpha(colors.onSolid, 0.2),
  },
  copy: { flex: 1, gap: 1 },
  title: { fontSize: 16, lineHeight: 22 },
  detail: { color: withAlpha(colors.onSolid, 0.85), fontSize: 13, lineHeight: 18 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: space[2],
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.onSolid, 0.2),
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
}));

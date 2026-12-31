import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { DismissButton } from "@/features/banners/DismissButton";
import { useDismissed } from "@/features/banners/useDismissed";
import { captureSupported, getCaptureHealth } from "@/features/capture/capture";
import { useTrackingDevice } from "@/features/ios-shortcuts/IosStatusCard";
import { useQuery } from "@/hooks/useQuery";
import { withAlpha } from "@/theme/alpha";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { withTimeout } from "@/lib/with-timeout";
import { getMessages, useMessages } from "@/i18n/messages";

import { androidConsoleModel, iosConsoleModel, WEB_CONSOLE, type ConsoleModel } from "./model";

const NOT_AVAILABLE: ConsoleModel = { tone: "neutral", get status() { return getMessages().connect.tracking.notAvailable; }, get detail() { return getMessages().connect.tracking.previewCannot; }, get action() { return getMessages().connect.tracking.open; }, cta: false, banner: false, route: "/capture" };

type Draw = { children: (model: ConsoleModel) => ReactNode };

/** The live state of Automatic Tracking on this phone, drawn however the screen wants. */
export function TrackingStatus({ children }: Draw) {
  useMessages();
  if (captureSupported) return <AndroidStatus>{children}</AndroidStatus>;
  if (Platform.OS === "ios") return <IosStatus>{children}</IosStatus>;
  return children(Platform.OS === "android" ? NOT_AVAILABLE : WEB_CONSOLE);
}

function IosStatus({ children }: Draw) {
  useMessages();
  const { data, error, loading } = useTrackingDevice();
  return children(iosConsoleModel(loading ? null : data, !!error));
}

function AndroidStatus({ children }: Draw) {
  useMessages();
  const { data, error, loading } = useQuery(loadAndroidHealth, { refreshIntervalMs: 30_000 });
  return children(androidConsoleModel(loading ? null : data, !!error));
}

/**
 * Automatic Tracking in More: one rounded row, set apart by a restrained
 * forest-to-green fill. It is an invitation, so it goes once tracking is set
 * up and comes back only if something needs doing. Settings always has the row.
 * The first "set it up" invitation can be closed; anything that needs fixing
 * cannot, and a search (`always`) still finds the row.
 */
export function TrackingConsole({ always = false }: { always?: boolean }) {
  const { hidden, dismiss } = useDismissed("tracking-invite");
  // The status word is already in the chosen language.
  const words = useMessages();
  return <TrackingStatus>{(model) => {
    if (always) return <ConsoleCard model={model} />;
    if (!model.banner) return null;
    const invitation = model.status === words.connect.tracking.notSetUp;
    if (invitation && hidden) return null;
    return <ConsoleCard model={model} onDismiss={invitation ? dismiss : undefined} />;
  }}</TrackingStatus>;
}

async function loadAndroidHealth() {
  const health = await withTimeout(() => getCaptureHealth());
  if (!health) throw new Error("Tracking status unavailable");
  return health;
}

export function ConsoleCard({ model, onDismiss }: { model: ConsoleModel; onDismiss?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const m = useMessages();
  const dot = model.tone === "positive" ? colors.moneyPositive : model.tone === "attention" ? colors.attention : withAlpha(colors.onSolid, 0.6);
  return (
    <View>
      <PressableScale
        accessibilityRole="link"
        accessibilityLabel={m.connect.tracking.title}
        accessibilityHint={`${model.status}. ${model.detail}`}
        onPress={() => router.push(model.route)}
        style={() => [styles.row, onDismiss && styles.dismissible]}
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
          <Text variant="bodyStrong" color="onSolid" style={styles.title}>{m.connect.tracking.title}</Text>
          <Text variant="caption" style={styles.detail}>{model.detail}</Text>
        </View>
        <View style={styles.pill}>
          {model.cta ? null : <View style={[styles.dot, { backgroundColor: dot }]} />}
          <Text variant="caption" color="onSolid" numberOfLines={1}>{model.cta ? model.action : model.status}</Text>
        </View>
        {onDismiss ? null : <Feather name="chevron-right" size={16} color={withAlpha(colors.onSolid, 0.8)} />}
      </PressableScale>
      {/* Beside the link, not inside it, so each is its own button to a screen reader. */}
      {onDismiss ? <View style={styles.dismiss} pointerEvents="box-none"><DismissButton label={getMessages().insights.banners.tracking} onPress={onDismiss} color={colors.onSolid} /></View> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 78,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: 28,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: colors.accentSolid,
  },
  dismissible: { paddingRight: 52 },
  dismiss: { position: "absolute", top: 0, bottom: 0, right: 4, justifyContent: "center" },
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

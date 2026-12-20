import { FoldFigure } from "@/components/brand/FoldFigure";
import { IconTile } from "@/components/ds/BrandIcon";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, FadeOut, Keyframe, ReduceMotion } from "react-native-reanimated";

import { Button, PressableScale, Text } from "@/components/ds";
import {
  actionAvailableHere,
  LAUNCHER_ACTIONS,
  LAUNCHER_LINKS,
  opensInApp,
  type LauncherAction,
} from "@/features/pay/launcher";
import type { PayConfig } from "@/features/pay/types";
import { launchPayAction } from "@/features/pay/launch-action";
import { PayPromptCard } from "@/features/app-experience/PayPromptCard";
import { config as appConfig } from "@/lib/config";
import { CONTROL_HEIGHT, hitSlopFor, radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

// The Pay & Services launcher, shown in a native form sheet (see
// (app)/pay-sheet.tsx), mirroring the web's launcher. It holds only what you need
// to start a payment; everything else lives in More. It is a plain View, not a
// ScrollView: the sheet sizes itself to this content, so there is no blank space
// below and nothing to scroll or mis-lay-out. One tap never executes a payment.
//
// Motion: the sheet's own slide and drag-to-dismiss are the platform's native sheet.
// Inside it, the rows rise and fade in with a short stagger, buttons scale slightly
// under the finger, and the info dialogs fade and settle in. Everything honours
// the system "reduce motion" setting.

type FeatherName = React.ComponentProps<typeof Feather>["name"];

const TILE_ICONS: Record<LauncherAction["id"], FeatherName> = {
  pay_person: "user",
  pay_merchant: "shopping-bag",
  buy_electricity: "zap",
  buy_airtime: "smartphone",
  government: "flag",
  ekash: "repeat",
};

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** A short rise-and-fade for one block of the sheet; `index` staggers them by 35ms. */
function rise(index: number) {
  return new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 8 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: EASE_OUT },
  })
    .duration(220)
    .delay(index * 35)
    .reduceMotion(ReduceMotion.System);
}

const dialogIn = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.95 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT },
})
  .duration(180)
  .reduceMotion(ReduceMotion.System);

type Info = "scan" | "request";

function infoText(t: ReturnType<typeof useMessages>["insights"]["launcher"]): Record<Info, { title: string; paragraphs: string[] }> {
  return {
    scan: { title: t.scanTitle, paragraphs: [t.scan1, t.scan2] },
    request: { title: t.requestTitle, paragraphs: [t.request1, t.request2] },
  };
}

export function PayLauncher({
  config,
  onClose,
  embedded = false,
}: {
  config: Partial<PayConfig>;
  /** Called before navigating, so the sheet can be dismissed first. */
  onClose: () => void;
  /** Drawn inside a screen (Express's Pay home) rather than the sheet: no header or Close button. */
  embedded?: boolean;
}) {
  const styles = useStyles();
  const msg = useMessages();
  const t = msg.insights.launcher;
  const text = infoText(t);
  const { colors } = useTheme();
  const [info, setInfo] = useState<Info | null>(null);

  function pick(action: LauncherAction) {
    if (!actionAvailableHere(action, config)) return;
    onClose();
    launchPayAction(action, config);
  }

  function openDirectory() {
    onClose();
    if (opensInApp(config)) router.push("/ussd");
    else Linking.openURL(`${appConfig.apiBaseUrl}${LAUNCHER_LINKS.ussd.path}`);
  }

  // Blocks enter in order, so the sheet fills top to bottom.
  let step = 0;

  return (
    <View style={[styles.root, embedded && styles.rootEmbedded]}>
      {embedded ? null : <Animated.View entering={rise(step++)} style={styles.header}>
        <GuideAnchor id="pay-overview" style={styles.headerText}>
          <Text variant="heading" accessibilityRole="header">
            {t.title}
          </Text>
          <Text variant="label" color="textMuted" numberOfLines={1}>
            {t.subtitle}
          </Text>
        </GuideAnchor>
      </Animated.View>}

      <View style={[styles.body, embedded && styles.bodyEmbedded]}>
        {/* Now and then, to someone on Classic: "Want OneLedger to open on Pay?" (never on Express's own Pay home). */}
        {embedded ? null : <PayPromptCard config={config} />}
        {config.scanToPay ? (
          <Animated.View entering={rise(step++)}>
            <GuideAnchor id="pay-scan"><FeatureRow
              tone="scan"
              label={t.scan}
              caption={t.scanCaption}
              icon={<Feather name="maximize" size={16} color={colors.onSolid} />}
              infoLabel={t.scanInfo}
              onInfo={() => setInfo("scan")}
              onPress={() => {
                onClose();
                router.push("/scan");
              }}
            /></GuideAnchor>
          </Animated.View>
        ) : null}

        {config.paymentRequests ? (
          <Animated.View entering={rise(step++)}>
            <GuideAnchor id="pay-request"><FeatureRow
              tone="request"
              label={t.request}
              caption={t.requestCaption}
              icon={<MaterialCommunityIcons name="hand-coin" size={18} color={colors.onSolid} />}
              infoLabel={t.requestInfo}
              onInfo={() => setInfo("request")}
              onPress={() => {
                onClose();
                router.push("/request-new");
              }}
            /></GuideAnchor>
          </Animated.View>
        ) : null}

        {opensInApp(config) ? (
          <Animated.View entering={rise(step++)}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t.myBanks}
              onPress={() => {
                onClose();
                router.push("/my-banks");
              }}
              style={(pressed) => [styles.myBanks, pressed && { borderColor: colors.accent }]}
            >
              <View style={styles.mono}><Feather name="credit-card" size={24} color={colors.textPrimary} /></View>
              <View style={styles.flex}>
                <Text variant="bodyStrong">{t.myBanks}</Text>
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {t.myBanksCaption}
                </Text>
              </View>
            </PressableScale>
          </Animated.View>
        ) : null}

        <GuideAnchor id="pay-services"><Animated.View entering={rise(step++)} style={styles.grid}>
          {LAUNCHER_ACTIONS.map((action) => {
            const available = actionAvailableHere(action, config);
            const brand = action.kind === "ekash";
            return (
              <PressableScale
                key={action.id}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                accessibilityState={{ disabled: !available }}
                disabled={!available}
                onPress={() => pick(action)}
                style={(pressed) => [
                  styles.tile,
                  brand && styles.tileEkash,
                  !available && styles.tileOff,
                  pressed && { borderColor: brand ? colors.ekashNavy : colors.accent },
                ]}
              >
                {brand && available
                  ? <IconTile name={TILE_ICONS[action.id]} size={30} deep/>
                  // Plain monochrome glyph: textPrimary is near-black on light and near-white on dark.
                  : <View style={styles.mono}><Feather name={TILE_ICONS[action.id]} size={24} color={available ? colors.textPrimary : colors.textMuted} /></View>}
                <View style={styles.flex}>
                  <Text variant="bodyStrong" numberOfLines={2} style={brand ? { color: colors.ekashNavy } : undefined}>
                    {action.label}
                  </Text>
                  {!available ? (
                    <Text variant="caption" color="textMuted">
                      {t.comingLater}
                    </Text>
                  ) : null}
                </View>
              </PressableScale>
            );
          })}
        </Animated.View></GuideAnchor>

        <Animated.View entering={rise(step++)}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={LAUNCHER_LINKS.ussd.label}
            onPress={openDirectory}
            style={(pressed) => [styles.primary, pressed && { backgroundColor: colors.brandAmberPressed }]}
          >
            <Text variant="bodyStrong" color="onAmber" style={styles.flex}>
              {LAUNCHER_LINKS.ussd.label}
            </Text>
            <Feather name="arrow-right" size={16} color={colors.onAmber} />
          </PressableScale>
        </Animated.View>

{embedded ? null : (
        <Animated.View entering={rise(step++)} style={styles.footer}>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={msg.common.close}
            onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && { backgroundColor: colors.background }]}
          >
            <Feather name="x" size={16} color={colors.textSecondary} />
            <Text variant="bodyStrong" color="textSecondary">
              {msg.common.close}
            </Text>
          </Pressable>
        </Animated.View>
        )}
      </View>

      {info ? (
        // A dialog over the sheet (not a Modal), so it can animate out as well as in.
        <Animated.View
          style={styles.scrim}
          accessibilityViewIsModal
          entering={rise(0)}
          exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.System)}
        >
          <Animated.View entering={dialogIn} style={styles.dialog}>
            {/* A help pop-up, not a payment: Fold explains. Kept small so it fits the sheet. */}
            <View style={{ alignItems: "center" }}><FoldFigure pose="guide" height={72} /></View>
            <Text variant="heading" accessibilityRole="header">
              {text[info].title}
            </Text>
            {text[info].paragraphs.map((text) => (
              <Text key={text} color="textSecondary">
                {text}
              </Text>
            ))}
            <Button label={t.gotIt} fullWidth onPress={() => setInfo(null)} />
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * The two highlighted shortcuts at the top: Scan to pay (green) and Request
 * payment (orange). The main area opens the feature; the small (i) at the right
 * explains it. No arrow: the colour and the icon already say "this is a feature".
 */
function FeatureRow({
  tone,
  label,
  caption,
  icon,
  infoLabel,
  onInfo,
  onPress,
}: {
  tone: "scan" | "request";
  label: string;
  caption: string;
  icon: ReactNode;
  infoLabel: string;
  onInfo: () => void;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const accent = tone === "scan" ? colors.moneyPositive : colors.moneyRequest;
  const solid = tone === "scan" ? colors.moneyPositiveSolid : colors.moneyRequestSolid;
  const highlight = tone === "scan" ? colors.moneyPositiveBg : colors.moneyRequestBg;
  return (
    <View style={[styles.feature, { borderColor: accent }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [styles.featureMain, pressed && { backgroundColor: highlight }]}
      >
        <View style={[styles.featureIcon, { backgroundColor: solid }]}>{icon}</View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{label}</Text>
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {caption}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={infoLabel}
        onPress={onInfo}
        hitSlop={hitSlopFor(CONTROL_HEIGHT.sm)}
        style={({ pressed }) => [styles.info, { borderLeftColor: accent }, pressed && { backgroundColor: highlight }]}
      >
        <Feather name="info" size={16} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  root: { backgroundColor: colors.surface },
  rootEmbedded: { backgroundColor: "transparent" },
  flex: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: space[4],
    paddingTop: space[4],
    paddingBottom: space[3],
  },
  headerText: { flex: 1 },
  body: { paddingHorizontal: space[4], paddingBottom: space[6], gap: space[3] },
  bodyEmbedded: { paddingHorizontal: 0, paddingBottom: 0 },
  feature: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.control,
    borderCurve: "continuous",
    borderWidth: 1,
    overflow: "hidden",
  },
  featureMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 52, paddingHorizontal: space[3] },
  featureIcon: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  info: {
    width: 44,
    alignSelf: "stretch",
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  tile: {
    flexBasis: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    // Android sizes a two-line label ("Government services") as one line, so the tile needs room for two.
    minHeight: Platform.OS === "android" ? 60 : 48,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radii.control,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.background,
  },
  myBanks: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 52,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radii.control,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.background,
  },
  // The eKash shortcut wears eKash's own teal (from its logo) so it stands apart from the other tiles.
  tileEkash: { borderColor: colors.ekash, backgroundColor: colors.ekashBg },
  tileOff: { opacity: 0.55 },
  mono: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  primary: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: CONTROL_HEIGHT.md + 4,
    paddingHorizontal: space[4],
    borderRadius: radii.control,
    borderCurve: "continuous",
    backgroundColor: colors.brandAmber,
  },
  footer: { gap: space[2] },
  // "Close" sits below the content, centred, so it is the last thing under the thumb.
  close: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    minHeight: CONTROL_HEIGHT.md,
    paddingHorizontal: space[5],
    borderRadius: radii.pill,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.4)",
    alignItems: "center",
    justifyContent: "center",
    padding: space[6],
  },
  dialog: {
    width: "100%",
    maxWidth: 360,
    gap: space[3],
    padding: space[5],
    borderRadius: radii.card,
    borderCurve: "continuous",
    backgroundColor: colors.surface,
  },
}));

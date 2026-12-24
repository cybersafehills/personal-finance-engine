import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useActiveSpace } from "@/features/spaces/ActiveSpaceProvider";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { formatDateTime } from "@/lib/kigali-time";
import { formatRwf } from "@/lib/money";
import { useMotionReduced } from "@/motion/preferences";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { listMessageChecks, type MessageCheck } from "./api";

/** Home shows the newest ones; the rest follow as these are answered. */
const SHOWN = 2;
const BLINK = { "0%": { opacity: 1 }, "50%": { opacity: 0.3 }, "100%": { opacity: 1 } };
const BLINKS = 6;

/**
 * The red rows above the recent transactions: messages only the person can
 * settle. Each blinks a few times when it appears, then stays still. Nothing
 * is drawn when there is nothing to ask, or when it could not be loaded.
 */
export function MessageCheckRows() {
  const { activeId } = useActiveSpace();
  const load = useCallback(() => listMessageChecks(activeId), [activeId]);
  const { data } = useQuery(load, { refreshIntervalMs: 60000 });
  if (!data?.length) return null;
  return <View style={{ gap: space[2] }}>{data.slice(0, SHOWN).map((check) => <CheckRow key={check.id} check={check} />)}</View>;
}

function CheckRow({ check }: { check: MessageCheck }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { amountsHidden } = usePrivacy();
  const reduced = useMotionReduced();
  const t = useMessages().activity.check;
  const amount = check.amount === null ? null : amountsHidden ? "••••••" : formatRwf(check.amount);
  return (
    <Animated.View
      testID="message-check-row"
      style={reduced ? undefined : { animationName: BLINK, animationDuration: "1.1s", animationIterationCount: BLINKS, animationTimingFunction: "ease-in-out" }}
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t.rowLabel(check.counterparty)}
        onPress={() => router.push({ pathname: "/check-message", params: { id: check.id } })}
        style={styles.row}
      >
        <View style={styles.icon} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Feather name="help-circle" size={22} color={colors.danger} />
        </View>
        <View style={styles.text}>
          <Text variant="bodyStrong" color="danger" numberOfLines={1}>{check.counterparty ?? t.rowTitle}</Text>
          <Text variant="caption" color="danger" numberOfLines={1}>{t.rowHint}</Text>
        </View>
        <View style={styles.right}>
          {amount ? <Text variant="bodyStrong" color="danger" tabular numberOfLines={1}>{amount}</Text> : null}
          <Text variant="caption" color="textMuted" numberOfLines={1}>{formatDateTime(check.occurredAt)}</Text>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radii.control, borderWidth: 1, borderColor: c.danger, backgroundColor: c.surface },
  icon: { width: 32, alignItems: "center" },
  text: { flex: 1, minWidth: 0, gap: 2 },
  right: { flexShrink: 0, maxWidth: "46%", alignItems: "flex-end", gap: 2 },
}));

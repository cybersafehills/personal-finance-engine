import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";

import { fetchWallets } from "@/api/mobile-api";
import { Text } from "@/components/ds";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";
import { makeStyles } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";

import { afterSending, type AfterFee } from "./paying-balance";

/**
 * Minimal's amount screen: what stays on the account once this payment and its fee go,
 * in its own small card under the amount so it is noticed. Recomputed on every digit.
 * Keeps its height while empty, so the amount above never jumps.
 */
export function AfterSendingCard({ accountId, amount, fee }: { accountId: string | null; amount: number | null; fee: AfterFee | null }) {
  const styles = useStyles();
  const load = useCallback(() => fetchWallets(), []);
  const { data } = useQuery(load);
  const { amountsHidden, fullPrivacy } = usePrivacy();
  const wallet = data?.ok ? data.wallets.find((w) => w.id === accountId) ?? null : null;
  const after = afterSending(wallet, amount, amountsHidden || fullPrivacy, fee);
  if (!after) return <View style={styles.space} testID="balance-after-space" />;
  return (
    <Animated.View entering={FadeIn.duration(180)} layout={LinearTransition.duration(200)} style={[styles.card, after.short && styles.cardShort]} testID="balance-after" accessible accessibilityLabel={after.accessibilityLabel} accessibilityLiveRegion="polite">
      <Text variant="caption" color={after.short ? "attention" : "textMuted"}>{after.caption}</Text>
      <Text style={[styles.value, after.short && styles.valueShort]} numberOfLines={1} adjustsFontSizeToFit>{after.value}</Text>
      <Text variant="caption" color="textMuted" numberOfLines={1} adjustsFontSizeToFit style={styles.math}>{after.math}</Text>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    space: { height: 78 },
    card: { alignSelf: "center", alignItems: "center", minWidth: 220, minHeight: 78, paddingHorizontal: 20, paddingVertical: 10, gap: 1, borderRadius: 18, borderCurve: "continuous", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, backgroundColor: colors.surface },
    cardShort: { borderColor: colors.attention },
    value: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28, color: colors.textPrimary, fontVariant: ["tabular-nums"] },
    math: { fontVariant: ["tabular-nums"] },
    valueShort: { color: colors.attention },
  }),
);

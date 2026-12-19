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
    <Animated.View entering={FadeIn.duration(180)} layout={LinearTransition.duration(200)} style={styles.line} testID="balance-after" accessible accessibilityLabel={after.accessibilityLabel} accessibilityLiveRegion="polite">
      <Text style={[styles.main, after.short && styles.mainShort]} numberOfLines={1} adjustsFontSizeToFit>{after.main}</Text>
      <Text variant="caption" color="textMuted" numberOfLines={1}>{after.sub}</Text>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    space: { height: 44 },
    // A soft pill: noticed, but quieter than the amount above it.
    line: { alignSelf: "center", alignItems: "center", minHeight: 44, paddingHorizontal: 18, paddingVertical: 6, borderRadius: 22, borderCurve: "continuous", backgroundColor: colors.surface },
    main: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22, color: colors.textPrimary, fontVariant: ["tabular-nums"] },
    mainShort: { color: colors.attention },
  }),
);

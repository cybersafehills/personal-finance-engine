import { useCallback } from "react";
import { StyleSheet, View } from "react-native";

import { fetchWallets } from "@/api/mobile-api";
import { Text } from "@/components/ds";
import { useAppExperience } from "@/features/app-experience/ExperienceLaunch";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";

import { balanceAfter, payingBalance } from "./paying-balance";

/**
 * Express only: a small line with the recorded balance of the paying account.
 * Its height is kept while loading and on failure, so the receiver box never
 * moves; the wallet list is where a balance problem is explained. Hidden
 * balances stay hidden here too: this is the first screen Express opens on.
 */
export function PayingBalanceLine({ accountId, amount = null, center = false }: { accountId: string | null; amount?: number | null; center?: boolean }) {
  const { effective } = useAppExperience();
  if (effective !== "express") return null;
  return <Line accountId={accountId} amount={amount} center={center} />;
}

function Line({ accountId, amount, center }: { accountId: string | null; amount: number | null; center: boolean }) {
  const load = useCallback(() => fetchWallets(), []);
  const { data } = useQuery(load);
  const { amountsHidden, fullPrivacy } = usePrivacy();
  const wallet = data?.ok ? data.wallets.find((w) => w.id === accountId) : null;
  const line = payingBalance(wallet, amountsHidden || fullPrivacy);
  if (!line) {
    return <Text variant="caption" accessibilityElementsHidden importantForAccessibility="no" testID="paying-balance-space" style={styles.line}>{" "}</Text>;
  }
  // Worked out live as the amount is typed: what stays on the account afterwards.
  const after = balanceAfter(wallet, amount, amountsHidden || fullPrivacy);
  return (
    <View style={styles.block}>
      <Text variant="caption" color="textSecondary" accessibilityLabel={line.accessibilityLabel} numberOfLines={1} style={[styles.line, center && styles.center]}>
        {line.text}
      </Text>
      {after ? (
        <Text variant="caption" color={after.short ? "attention" : "textPrimary"} accessibilityLabel={after.accessibilityLabel} accessibilityLiveRegion="polite" numberOfLines={1} testID="balance-after" style={[styles.line, center && styles.center]}>
          {after.text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ block: { gap: 2 }, line: { paddingHorizontal: 4 }, center: { textAlign: "center" } });

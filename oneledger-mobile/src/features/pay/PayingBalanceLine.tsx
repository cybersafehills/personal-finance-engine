import { useCallback } from "react";
import { StyleSheet } from "react-native";

import { fetchWallets } from "@/api/mobile-api";
import { Text } from "@/components/ds";
import { useAppExperience } from "@/features/app-experience/ExperienceLaunch";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { useQuery } from "@/hooks/useQuery";

import { payingBalance } from "./paying-balance";
import { useMessages } from "@/i18n/messages";

/**
 * Express only: a small line with the recorded balance of the paying account.
 * Its height is kept while loading and on failure, so the receiver box never
 * moves; the wallet list is where a balance problem is explained. Hidden
 * balances stay hidden here too: this is the first screen Express opens on.
 */
export function PayingBalanceLine({ accountId }: { accountId: string | null }) {
  const { effective } = useAppExperience();
  if (effective !== "express") return null;
  return <Line accountId={accountId} />;
}

function Line({ accountId }: { accountId: string | null }) {
  const load = useCallback(() => fetchWallets(), []);
  const { data } = useQuery(load);
  const { amountsHidden, fullPrivacy } = usePrivacy();
  useMessages(); // payingBalance reads the current language
  const wallet = data?.ok ? data.wallets.find((w) => w.id === accountId) : null;
  const line = payingBalance(wallet, amountsHidden || fullPrivacy);
  if (!line) {
    return <Text variant="caption" accessibilityElementsHidden importantForAccessibility="no" testID="paying-balance-space" style={styles.line}>{" "}</Text>;
  }
  return (
    <Text variant="caption" color="textSecondary" accessibilityLabel={line.accessibilityLabel} numberOfLines={1} style={styles.line}>
      {line.text}
    </Text>
  );
}

const styles = StyleSheet.create({ line: { paddingHorizontal: 4 } });

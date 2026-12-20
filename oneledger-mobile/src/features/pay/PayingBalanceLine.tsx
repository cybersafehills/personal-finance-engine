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
export function PayingBalanceLine({ accountId, amount = null, center = false }: { accountId: string | null; amount?: number | null; center?: boolean }) {
  const { effective } = useAppExperience();
  if (effective !== "express") return null;
  return <Line accountId={accountId} amount={amount} center={center} />;
}

function Line({ accountId, amount, center }: { accountId: string | null; amount: number | null; center: boolean }) {
  const load = useCallback(() => fetchWallets(), []);
  const { data } = useQuery(load);
  const { amountsHidden, fullPrivacy } = usePrivacy();
  const words = useMessages().pay.after; // payingBalance reads the current language too
  const wallet = data?.ok ? data.wallets.find((w) => w.id === accountId) : null;
  const line = payingBalance(wallet, amountsHidden || fullPrivacy);
  if (!line) {
    return <Text variant="caption" accessibilityElementsHidden importantForAccessibility="no" testID="paying-balance-space" style={styles.line}>{" "}</Text>;
  }
  // Only a confirmed balance is compared: an estimate or an old figure is no reason to warn.
  const confirmed = wallet?.balance.status === "confirmed" && wallet.balance.amountMinor !== null ? wallet.balance.amountMinor : null;
  const over = !amountsHidden && !fullPrivacy && amount !== null && confirmed !== null && BigInt(amount) > confirmed;
  return (
    <Text variant="caption" color={over ? "attention" : "textSecondary"} accessibilityLabel={over ? words.overBalanceLabel(line.accessibilityLabel) : line.accessibilityLabel} numberOfLines={1} style={[styles.line, center && styles.center]}>
      {over ? words.overBalance(line.text) : line.text}
    </Text>
  );
}

const styles = StyleSheet.create({ line: { paddingHorizontal: 4 }, center: { textAlign: "center" } });

import { useCallback } from "react";
import { StyleSheet } from "react-native";

import { fetchWallets } from "@/api/mobile-api";
import { Text } from "@/components/ds";
import { useAppExperience } from "@/features/app-experience/ExperienceLaunch";
import { useQuery } from "@/hooks/useQuery";

import { payingBalance } from "./paying-balance";

/**
 * Express only: a small line with the recorded balance of the paying account.
 * Shows nothing while loading or on failure, so it never shifts Pay around
 * with errors; the wallet list is where a balance problem is explained.
 */
export function PayingBalanceLine({ accountId }: { accountId: string | null }) {
  const { effective } = useAppExperience();
  if (effective !== "express" || !accountId) return null;
  return <Line accountId={accountId} />;
}

function Line({ accountId }: { accountId: string }) {
  const load = useCallback(() => fetchWallets(), []);
  const { data } = useQuery(load);
  const wallet = data?.ok ? data.wallets.find((w) => w.id === accountId) : null;
  const line = payingBalance(wallet);
  if (!line) return null;
  return (
    <Text variant="caption" color="textSecondary" accessibilityLabel={line.accessibilityLabel} numberOfLines={1} style={styles.line}>
      {line.text}
    </Text>
  );
}

const styles = StyleSheet.create({ line: { paddingHorizontal: 4 } });

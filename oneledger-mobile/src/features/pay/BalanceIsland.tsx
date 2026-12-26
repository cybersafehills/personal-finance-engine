import Feather from "@expo/vector-icons/Feather";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition, ZoomIn } from "react-native-reanimated";

import { fetchWallets } from "@/api/mobile-api";
import { Text } from "@/components/ds";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import type { Wallet } from "@/features/wallets/types";
import { useQuery } from "@/hooks/useQuery";
import { useMessages } from "@/i18n/messages";
import { localizeAmount } from "@/lib/money";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";

import { formatAmount } from "../../../../web/shared/financial";
import { payingBalance } from "./paying-balance";

/** How long the island stays open on a change in the balance before it settles back. */
const OPEN_MS = 2600;
const SETTLE = LinearTransition.duration(260);

/**
 * Minimal's balance, as a small white island: on Home's top row and under the title of the
 * amount screen. It shows the account Pay would pay from (the given account, else the
 * primary one). When the balance moves (a transfer recorded, money received) it opens for a
 * moment to show by how much, then settles. Nothing is drawn while the balance is unknown or
 * balances aren't available, and a hidden balance stays hidden.
 */
export function BalanceIsland(props: IslandProps) {
  // Minimal's alone: wherever it is placed, it never draws over Classic.
  return useMinimalMode() ? <Island {...props} /> : <>{props.fallback}</>;
}

type IslandProps = { accountId?: string | null; testID?: string; /** Home's crowded top row: "Balance" small, over the figure. */ stacked?: boolean; /** Drawn instead while there is no balance to show (e.g. the page title). */ fallback?: ReactNode };

function Island({ accountId = null, testID = "balance-island", fallback = null, stacked = false }: IslandProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const words = useMessages().pay.island;
  const load = useCallback(() => fetchWallets(), []);
  // Read again now and then, so a payment that lands shows here without leaving the screen.
  const { data } = useQuery(load, { refreshIntervalMs: 30000 });
  const { amountsHidden, fullPrivacy } = usePrivacy();
  const hidden = amountsHidden || fullPrivacy;
  const wallets = data?.ok ? data.wallets : [];
  const wallet = pick(wallets, accountId);
  const known = wallet && wallet.balance.status !== "unavailable" && wallet.balance.amountMinor !== null ? wallet.balance.amountMinor : null;
  const change = useChange(wallet?.id ?? null, hidden ? null : known);
  if (!wallet) return <>{fallback}</>;
  if (hidden) {
    return (
      <Animated.View entering={ZoomIn.duration(220)} style={styles.island} testID={testID} accessible accessibilityLabel={words.hiddenLabel}>
        <Feather name="eye-off" size={13} color={colors.background} />
        <Text style={styles.value}>{words.hidden}</Text>
      </Animated.View>
    );
  }
  const line = payingBalance(wallet, false);
  if (known === null || !line) return <>{fallback}</>;
  const sure = wallet.balance.status === "confirmed";
  const value = localizeAmount(formatAmount(known, wallet.currency, false));
  return (
    <Animated.View entering={ZoomIn.duration(220)} layout={SETTLE} style={styles.island} testID={testID} accessible accessibilityRole="text" accessibilityLabel={line.accessibilityLabel}>
      {/* Solid for a confirmed balance, hollow for an estimate (also written as ≈). */}
      <View style={[styles.dot, sure ? { backgroundColor: colors.background } : styles.hollow]} />
      {stacked ? (
        <View style={styles.stack}>
          <Text style={styles.stackLabel}>{words.balance}</Text>
          <Text style={styles.stackValue} numberOfLines={1} adjustsFontSizeToFit>{sure ? value : `≈ ${value}`}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.label}>{words.balance}</Text>
          <Text style={styles.value} numberOfLines={1}>{sure ? value : `≈ ${value}`}</Text>
        </>
      )}
      {change ? (
        <Animated.View key={change.key} entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={styles.change} accessibilityLiveRegion="polite" accessibilityLabel={words.change(change.up, localizeAmount(formatAmount(change.by, wallet.currency, false)))}>
          <Feather name={change.up ? "arrow-down-left" : "arrow-up-right"} size={12} color={colors.background} />
          <Text style={styles.changeText}>{`${change.up ? "+" : "−"}${localizeAmount(formatAmount(change.by, wallet.currency, false))}`}</Text>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function pick(wallets: readonly Wallet[], accountId: string | null): Wallet | null {
  if (accountId) return wallets.find((w) => w.id === accountId) ?? null;
  // Home: the primary account when its balance is known, else the first one that has a balance
  // (often the mobile-money account Pay uses), so a cash account with no figure doesn't hide it.
  const known = (w: Wallet) => w.balance.status !== "unavailable" && w.balance.amountMinor !== null;
  return wallets.find((w) => w.isPrimary && known(w)) ?? wallets.find(known) ?? null;
}

/** The last move in the balance of one account, open for a moment. Switching accounts is not a move. */
function useChange(id: string | null, amount: bigint | null) {
  const last = useRef<{ id: string | null; amount: bigint | null }>({ id, amount });
  const [change, setChange] = useState<{ key: number; up: boolean; by: bigint } | null>(null);
  useEffect(() => {
    const before = last.current;
    last.current = { id, amount };
    if (before.id !== id || before.amount === null || amount === null || before.amount === amount) return;
    const diff = amount - before.amount;
    setChange({ key: Date.now(), up: diff > 0n, by: diff > 0n ? diff : -diff });
    const t = setTimeout(() => setChange(null), OPEN_MS);
    return () => clearTimeout(t);
  }, [id, amount]);
  return change;
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    // Inverted from the page: white with black text in Minimal's dark scheme.
    island: { alignSelf: "center", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 7, minHeight: 34, paddingHorizontal: 14, borderRadius: 17, borderCurve: "continuous", backgroundColor: colors.textPrimary, overflow: "hidden" },
    dot: { width: 7, height: 7, borderRadius: 4 },
    hollow: { borderWidth: 1.5, borderColor: colors.background },
    label: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 17, color: colors.background, opacity: 0.6 },
    stack: { flexShrink: 1, minWidth: 0, paddingVertical: 3 },
    stackLabel: { fontFamily: fonts.regular, fontSize: 10, lineHeight: 12, color: colors.background, opacity: 0.6 },
    stackValue: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.background, fontVariant: ["tabular-nums"] },
    value: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 19, color: colors.background, fontVariant: ["tabular-nums"] },
    change: { flexDirection: "row", alignItems: "center", gap: 3, marginLeft: 2, paddingLeft: 8, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.background },
    changeText: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 17, color: colors.background, fontVariant: ["tabular-nums"] },
  }),
);

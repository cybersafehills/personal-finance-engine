import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Text } from "@/components/ds";
import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { usePrivacy } from "@/features/privacy/PrivacyProvider";
import { STATUS_LABEL } from "@/features/wallets/display";
import type { Wallet } from "@/features/wallets/types";
import { formatMoney } from "@/lib/money";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

/**
 * The wallets at the foot of Home: each with its own balance and what that
 * balance rests on, never added together. Tapping one opens it; the last tile
 * opens all wallets.
 */
export function WalletStrip({ wallets }: { wallets: Wallet[] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { amountsHidden } = usePrivacy();

  return <ScrollView testID="wallet-strip" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
    {wallets.map((w) => {
      const amount = w.balance.amountMinor === null ? "—" : formatMoney(w.balance.amountMinor, w.currency);
      const spoken = amountsHidden ? "amount hidden" : w.balance.amountMinor === null ? "no balance yet" : amount;
      return <Pressable
        key={w.id}
        accessibilityRole="button"
        accessibilityLabel={`Open ${w.name}, ${spoken}, ${STATUS_LABEL[w.balance.status]}`}
        onPress={() => router.push({ pathname: "/wallet/[id]", params: { id: w.id } })}
        style={styles.tile}
      >
        <View style={styles.name}><WalletLogo provider={w.provider} name={w.name} size={24} /><Text variant="label" numberOfLines={1} style={styles.nameText}>{w.name}</Text></View>
        <Text variant="bodyStrong" tabular numberOfLines={1}>{amountsHidden ? "••••••" : amount}</Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>{STATUS_LABEL[w.balance.status]}</Text>
      </Pressable>;
    })}
    <GuideAnchor id="home-wallets-manage" style={styles.anchor}>
      <Pressable accessibilityRole="button" accessibilityLabel="All wallets" onPress={() => router.push("/wallets")} style={[styles.tile, styles.all]}>
        <View style={styles.allRow}><Text variant="label" color="accent">All wallets</Text><Feather name="arrow-right" size={14} color={colors.accent} /></View>
      </Pressable>
    </GuideAnchor>
  </ScrollView>;
}

const useStyles = makeStyles((c) => StyleSheet.create({
  row: { gap: 8, paddingVertical: 2, paddingHorizontal: 1 },
  tile: { minWidth: 136, maxWidth: 200, minHeight: 76, padding: 12, gap: 3, borderRadius: 14, borderWidth: 1.5, borderColor: c.borderSubtle, backgroundColor: c.surface },
  name: { flexDirection: "row", alignItems: "center", gap: 6 },
  nameText: { flexShrink: 1 },
  anchor: { alignSelf: "stretch" },
  all: { flex: 1, minWidth: 112, justifyContent: "center", alignItems: "center" },
  allRow: { flexDirection: "row", alignItems: "center", gap: 4 },
}));

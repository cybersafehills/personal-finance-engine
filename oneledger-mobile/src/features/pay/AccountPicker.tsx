import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { NETWORK_PROVIDERS, ProviderLogo } from "@/features/ussd/ProviderLogo";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { accountNetwork } from "./target";

type PickerAccount = { id: string; name: string; provider?: string | null };

/** The account's network tile (MTN, Airtel), or null for a bank, cash or unknown account. */
function AccountLogo({ account, size }: { account: PickerAccount; size: number }) {
  const network = accountNetwork(account.provider);
  if (!network) return null;
  const p = NETWORK_PROVIDERS[network];
  return <ProviderLogo slug={p.slug} name={p.name} size={size} />;
}

/**
 * Which account pays, directly under who is paid. With one account it is a plain line;
 * with more it opens a list. The choice also decides the route (own network or eKash).
 */
export function AccountPicker({
  accounts,
  appearance = "default",
  selectedId,
  disabled = false,
  onSelect,
}: {
  appearance?: "default" | "card" | "compact";
  accounts: readonly PickerAccount[];
  selectedId: string | null;
  disabled?: boolean;
  onSelect(id: string): void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = accounts.find((a) => a.id === selectedId) ?? accounts[0];
  if (!selected) return null;
  const compact = appearance === "compact";
  const card = appearance === "card";
  const cardContent = (
    <>
      {accountNetwork(selected.provider) ? <AccountLogo account={selected} size={34} /> : <View style={styles.accountIcon}><Feather name="credit-card" size={18} color={colors.accent} /></View>}
      <View style={styles.grow}>
        <Text variant="caption" color="textSecondary" accessibilityLabel={`Paying from ${selected.name}`}>Paying from</Text>
        <Text variant="bodyStrong">{selected.name}</Text>
      </View>
    </>
  );
  if (accounts.length === 1 && compact) {
    return (
      <View style={styles.compactSingleRow} accessible accessibilityLabel={`Paying from ${selected.name}`}>
        <AccountLogo account={selected} size={22} />
        <Text variant="caption" color="onSolid" numberOfLines={1} style={styles.compactSingle}>{selected.name}</Text>
      </View>
    );
  }
  if (accounts.length === 1 && card) return <View style={[styles.field, styles.card]}>{cardContent}</View>;
  if (accounts.length === 1) {
    return (
      <Text variant="caption" color="textMuted" style={styles.single}>
        Paying from {selected.name}
      </Text>
    );
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Paying from ${selected.name}. Change account`}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.field, card && styles.card, compact && styles.compact, pressed && styles.pressed]}
      >
        {compact ? <><AccountLogo account={selected} size={22} /><Text variant="caption" color="onSolid" numberOfLines={1} style={styles.grow}>{selected.name}</Text></> : card ? cardContent : <><Text variant="label" color="textMuted">From</Text>
        <Text variant="bodyStrong" numberOfLines={1} style={styles.grow}>{selected.name}</Text></>}
        <Feather name="chevron-down" size={compact ? 14 : 20} color={compact ? colors.onSolid : colors.accent} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close account list" style={styles.scrim} onPress={() => setOpen(false)}>
          {/* Taps inside the list must not close it. */}
          <Pressable accessible={false} style={styles.menu} onPress={() => {}}>
            <Text variant="heading" accessibilityRole="header">Pay from</Text>
            <ScrollView style={styles.list}>
              {accounts.map((a) => {
                const on = a.id === selected.id;
                return (
                  <Pressable
                    key={a.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={a.name}
                    onPress={() => {
                      setOpen(false);
                      if (!on) onSelect(a.id);
                    }}
                    style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && styles.pressed]}
                  >
                    <AccountLogo account={a} size={32} />
                    <Text variant={on ? "bodyStrong" : "body"} style={styles.grow}>{a.name}</Text>
                    {on ? <Feather name="check" size={18} color={colors.accent} /> : <View style={styles.spacer} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  compact: { minHeight: 44, maxWidth: "100%", flexShrink: 1, borderWidth: 0, paddingHorizontal: 8, backgroundColor: "rgba(255,255,255,0.12)", gap: 4 },
  compactSingle: { flexShrink: 1, paddingVertical: 8 },
  compactSingleRow: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, paddingHorizontal: 6 },
  card: { minHeight: 64, paddingVertical: 10, borderColor: c.borderSubtle, backgroundColor: c.background },
  accountIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: c.accentBg },
  single: { textAlign: "center" },
  grow: { flex: 1, minWidth: 0 },
  field: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 48, paddingHorizontal: 14, borderRadius: radii.card, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: c.surface },
  pressed: { backgroundColor: c.accentBg },
  scrim: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.4)", padding: space[6] },
  menu: { width: "100%", maxWidth: 420, maxHeight: "70%", alignSelf: "center", padding: space[4], gap: space[2], borderRadius: 20, backgroundColor: c.surface },
  list: { flexGrow: 0 },
  option: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 52, paddingHorizontal: space[3], borderRadius: radii.control },
  optionOn: { backgroundColor: c.accentBg },
  spacer: { width: 18 },
}));

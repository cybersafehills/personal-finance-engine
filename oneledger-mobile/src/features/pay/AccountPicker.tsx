import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { WalletLogo } from "@/components/brand/ProviderLogo";
import { Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";
import { useMessages } from "@/i18n/messages";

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
  accounts: readonly { id: string; name: string; provider?: string | null }[];
  selectedId: string | null;
  disabled?: boolean;
  onSelect(id: string): void;
}) {
  const styles = useStyles();
  const m = useMessages().pay;
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = accounts.find((a) => a.id === selectedId) ?? accounts[0];
  if (!selected) return null;
  const compact = appearance === "compact";
  const card = appearance === "card";
  const cardContent = (
    <>
      <WalletLogo provider={selected.provider} name={selected.name} size={34} />
      <View style={styles.grow}>
        <Text variant="caption" color="textSecondary" accessibilityLabel={m.picker.payingFromName(selected.name)}>{m.picker.payingFrom}</Text>
        <Text variant="bodyStrong">{selected.name}</Text>
      </View>
    </>
  );
  if (accounts.length === 1 && compact) {
    return (
      <View style={styles.compactSingleRow} accessible accessibilityLabel={m.picker.payingFromName(selected.name)}>
        <WalletLogo provider={selected.provider} name={selected.name} size={22} />
        <Text variant="caption" color="onSolid" numberOfLines={1} style={styles.compactSingle}>{selected.name}</Text>
      </View>
    );
  }
  if (accounts.length === 1 && card) return <View style={[styles.field, styles.card]}>{cardContent}</View>;
  if (accounts.length === 1) {
    return (
      <Text variant="caption" color="textMuted" style={styles.single}>
        {m.picker.payingFromName(selected.name)}
      </Text>
    );
  }
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.picker.change(selected.name)}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.field, card && styles.card, compact && styles.compact, pressed && styles.pressed]}
      >
        {compact ? <><WalletLogo provider={selected.provider} name={selected.name} size={22} /><Text variant="caption" color="onSolid" numberOfLines={1} style={styles.grow}>{selected.name}</Text></> : card ? cardContent : <><Text variant="label" color="textMuted">{m.picker.from}</Text>
        <Text variant="bodyStrong" numberOfLines={1} style={styles.grow}>{selected.name}</Text></>}
        <Feather name="chevron-down" size={compact ? 14 : 20} color={compact ? colors.onSolid : colors.accent} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.scrim} onAccessibilityEscape={() => setOpen(false)}>
          {/* Behind the list, never around it: iOS reads a button and everything inside it as one item. */}
          <Pressable accessibilityRole="button" accessibilityLabel={m.picker.close} style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.menu}>
            <Text variant="heading" accessibilityRole="header">{m.picker.title}</Text>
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
                    <WalletLogo provider={a.provider} name={a.name} size={32} />
                    <Text variant={on ? "bodyStrong" : "body"} style={styles.grow}>{a.name}</Text>
                    {on ? <Feather name="check" size={18} color={colors.accent} /> : <View style={styles.spacer} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  compact: { minHeight: 44, maxWidth: "100%", flexShrink: 1, borderWidth: 0, paddingHorizontal: 8, backgroundColor: "rgba(255,255,255,0.12)", gap: 4 },
  compactSingle: { flexShrink: 1, paddingVertical: 8 },
  compactSingleRow: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, paddingHorizontal: 6 },
  card: { minHeight: 64, paddingVertical: 10, borderColor: c.borderSubtle, backgroundColor: c.background },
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

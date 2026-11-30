import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

/**
 * Which account pays, directly under who is paid. With one account it is a plain line;
 * with more it opens a list. The choice also decides the route (own network or eKash).
 */
export function AccountPicker({
  accounts,
  selectedId,
  disabled = false,
  onSelect,
}: {
  accounts: readonly { id: string; name: string }[];
  selectedId: string | null;
  disabled?: boolean;
  onSelect(id: string): void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = accounts.find((a) => a.id === selectedId) ?? accounts[0];
  if (!selected) return null;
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
        style={({ pressed }) => [styles.field, pressed && styles.pressed]}
      >
        <Text variant="label" color="textMuted">From</Text>
        <Text variant="bodyStrong" numberOfLines={1} style={styles.grow}>{selected.name}</Text>
        <Feather name="chevron-down" size={20} color={colors.accent} />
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

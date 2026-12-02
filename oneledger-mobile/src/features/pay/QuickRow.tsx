import Feather from "@expo/vector-icons/Feather";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { AVATAR_COLORS, radii } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import type { QuickContact } from "./quick-contacts";

const TINTS = Object.values(AVATAR_COLORS);

export function initialsOf(name: string): string {
  const letters = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
  return letters || "#";
}

/** The same person keeps the same colour from one screen to the next. */
function tint(key: string) {
  let n = 0;
  for (const c of key) n = (n + c.charCodeAt(0)) % TINTS.length;
  return TINTS[n];
}

/** A sideways row of people to pay, led by one extra tile. Home and Pay share it. */
export function QuickRow({ contacts, selectedKey, onSelect, first }: {
  contacts: readonly QuickContact[];
  selectedKey?: string | null;
  onSelect(contact: QuickContact): void;
  first: { label: string; accessibilityLabel: string; selected?: boolean; onPress(): void; wrap?: (tile: React.ReactElement) => React.ReactElement };
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const firstTile = (
    <Pressable accessibilityRole="button" accessibilityLabel={first.accessibilityLabel} accessibilityState={{ selected: !!first.selected }} onPress={first.onPress} style={styles.tile}>
      <View style={[styles.circle, styles.dashed]}><Feather name="plus" size={22} color={colors.textPrimary} /></View>
      <Text variant="caption" numberOfLines={1}>{first.label}</Text>
      <View style={[styles.mark, first.selected && styles.markOn]} />
    </Pressable>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
      {first.wrap ? first.wrap(firstTile) : firstTile}
      {contacts.map((c) => {
        const t = tint(c.key);
        const selected = selectedKey === c.key;
        return (
          <Pressable key={c.key} accessibilityRole="button" accessibilityLabel={c.trusted ? `${c.name} (trusted)` : c.name} accessibilityState={{ selected }} onPress={() => onSelect(c)} style={styles.tile}>
            <View style={[styles.circle, { backgroundColor: t.bg }, selected && styles.ringed]}>
              <Text variant="bodyStrong" style={{ color: t.ink }}>{initialsOf(c.name)}</Text>
            </View>
            <Text variant="caption" numberOfLines={1} color={selected ? "textPrimary" : "textMuted"}>{c.name.split(/\s+/)[0]}</Text>
            <View style={[styles.mark, selected && styles.markOn]} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { gap: 10, paddingHorizontal: 2 },
  tile: { width: 62, alignItems: "center", gap: 4 },
  circle: { width: 52, height: 52, borderRadius: radii.pill, alignItems: "center", justifyContent: "center" },
  dashed: { borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.borderStrong },
  ringed: { borderWidth: 2, borderColor: colors.textPrimary },
  mark: { height: 2, width: 44, borderRadius: 1, backgroundColor: "transparent" },
  markOn: { backgroundColor: colors.textPrimary },
}));

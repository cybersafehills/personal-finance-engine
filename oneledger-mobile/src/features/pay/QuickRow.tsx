import Feather from "@expo/vector-icons/Feather";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { AVATAR_COLORS, radii } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { ContactAvatar } from "@/features/profile/ContactAvatar";
import { payeeImage } from "./payee-images";
import type { QuickContact } from "./quick-contacts";
import { useMessages } from "@/i18n/messages";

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
export function QuickRow({ contacts, selectedKey, onSelect, first, shortcut, appearance = "default", disabled = false }: {
  appearance?: "default" | "chips";
  disabled?: boolean;
  contacts: readonly QuickContact[];
  selectedKey?: string | null;
  onSelect(contact: QuickContact): void;
  first: { label: string; accessibilityLabel: string; selected?: boolean; onPress(): void; wrap?: (tile: React.ReactElement) => React.ReactElement };
  /** A small chip pinned at the far end that opens another screen; people scroll between it and the first tile. */
  shortcut?: { label: string; icon: React.ComponentProps<typeof Feather>["name"]; onPress(): void };
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const chips = appearance === "chips";
  const m = useMessages().pay;
  const firstTile = (
    <Pressable accessibilityRole="button" accessibilityLabel={first.accessibilityLabel} accessibilityState={{ selected: !!first.selected }} disabled={disabled} onPress={first.onPress} style={[styles.tile, chips && styles.chipTile, chips && first.selected && styles.chipSelected]}>
      <View style={[styles.circle, styles.dashed, chips && styles.chipCircle]}><Feather name="plus" size={22} color={colors.textPrimary} /></View>
      <Text variant="caption" numberOfLines={1}>{first.label}</Text>
      {!chips ? <View style={[styles.mark, first.selected && styles.markOn]} /> : null}
    </Pressable>
  );
  return (
    <View style={styles.bar}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.row}>
      {first.wrap ? first.wrap(firstTile) : firstTile}
      {contacts.map((c) => {
        const t = tint(c.key);
        const selected = selectedKey === c.key;
        return (
          <Pressable key={c.key} accessibilityRole="button" accessibilityLabel={c.trusted ? m.quick.trusted(c.name) : c.name} accessibilityState={{ selected }} disabled={disabled} onPress={() => onSelect(c)} style={[styles.tile, chips && styles.chipTile, chips && selected && styles.chipSelected]}>
            <View style={[styles.circle, { backgroundColor: t.bg }, selected && !chips && styles.ringed, chips && styles.chipCircle]}>
              {c.isCode ? (
                <Text variant={chips ? "caption" : "bodyStrong"} style={{ color: t.ink }}>{initialsOf(c.name)}</Text>
              ) : c.kind === "pay_person" ? (
                <ContactAvatar name={c.name} size={chips ? 28 : 52} />
              ) : (
                <Image source={payeeImage(c)} style={styles.picture} accessibilityIgnoresInvertColors />
              )}
            </View>
            <Text variant="caption" numberOfLines={1} color={selected ? "textPrimary" : "textMuted"}>{c.name.split(/\s+/)[0]}</Text>
            {!chips ? <View style={[styles.mark, selected && styles.markOn]} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
      {shortcut ? (
        <Pressable accessibilityRole="button" accessibilityLabel={shortcut.label} disabled={disabled} onPress={shortcut.onPress} hitSlop={6} style={styles.shortcut}>
          <Feather name={shortcut.icon} size={14} color={colors.textPrimary} />
          <Text variant="caption" numberOfLines={1}>{shortcut.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  chipTile: { width: "auto", flexDirection: "row", minHeight: 44, paddingLeft: 6, paddingRight: 12, paddingVertical: 5, gap: 7, borderWidth: 1, borderColor: colors.borderSubtle, borderRadius: 999, backgroundColor: colors.surface },
  chipSelected: { borderColor: colors.accent, backgroundColor: colors.accentBg },
  chipCircle: { width: 28, height: 28 },
  row: { gap: 10, paddingHorizontal: 2 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8 },
  scroll: { flex: 1 },
  shortcut: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 34, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderSubtle, borderRadius: 999, backgroundColor: colors.surface },
  tile: { width: 62, alignItems: "center", gap: 4 },
  circle: { width: 52, height: 52, borderRadius: radii.pill, alignItems: "center", justifyContent: "center" },
  picture: { width: "100%", height: "100%", borderRadius: radii.pill },
  dashed: { borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.borderStrong },
  ringed: { borderWidth: 2, borderColor: colors.textPrimary },
  mark: { height: 2, width: 44, borderRadius: 1, backgroundColor: "transparent" },
  markOn: { backgroundColor: colors.textPrimary },
}));

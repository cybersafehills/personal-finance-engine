import Feather from "@expo/vector-icons/Feather";
import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { Button } from "./Button";
import { PressableScale } from "./PressableScale";
import { Text } from "./Text";
import { TextField } from "./TextField";
import { useMessages } from "@/i18n/messages";

export type SelectOption = { value: string; label: string; hint?: string };

/** Lists longer than this get a search box in the picker. */
export const PICKER_SEARCH_THRESHOLD = 8;

/**
 * One tidy selector for a long list of options (providers, categories, accounts):
 * a single "Provider: All" button that opens a bottom sheet with a search box and a
 * radio list, instead of a cloud of pills that pushes the real content off screen.
 * `value === null` means "no filter"; with `allLabel` set the sheet offers it as the
 * first row and a Reset action, and the button shows an active-filter badge.
 */
export function SelectField({
  label,
  options,
  value,
  onChange,
  allLabel,
  placeholder: placeholderProp,
  searchable,
  disabled = false,
  renderLeading,
}: {
  label: string;
  options: readonly SelectOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  /** Label of the "no filter" choice ("All providers"). Omit for a required selection. */
  allLabel?: string;
  placeholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  /** A small leading visual per option (a logo tile, for instance). */
  renderLeading?: (option: SelectOption) => React.ReactNode;
}) {
  const styles = useStyles();
  const msg = useMessages();
  const t = msg.insights.ds;
  const placeholder = placeholderProp ?? t.choose;
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((o) => o.value === value) ?? null;
  const active = allLabel !== undefined && value !== null;
  const showSearch = searchable ?? options.length > PICKER_SEARCH_THRESHOLD;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);
  const rows: SelectOption[] = allLabel !== undefined && query.trim() === "" ? [{ value: "", label: allLabel }, ...shown] : [...shown];
  const summary = selected?.label ?? allLabel ?? placeholder;

  function close() { setOpen(false); setQuery(""); }
  function choose(next: string | null) { onChange(next); close(); }

  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t.selectA11y(label, summary, active)}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={(pressed) => [styles.field, active && styles.fieldActive, pressed && styles.pressed]}
      >
        <View style={styles.fieldText}>
          <Text variant="caption" color="textMuted">{label}</Text>
          <Text variant="bodyStrong" numberOfLines={1}>{summary}</Text>
        </View>
        {active ? <View accessible={false} style={styles.dot}><Text variant="caption" color="onSolid" style={styles.dotText}>1</Text></View> : null}
        <Feather name="chevron-down" size={18} color={colors.textMuted} />
      </PressableScale>
      <Modal visible={open} animationType="slide" transparent onRequestClose={close} accessibilityViewIsModal>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.keyboard}>
        <Pressable accessibilityRole="button" accessibilityLabel={msg.common.close} onPress={close} style={styles.scrim} />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text variant="heading" accessibilityRole="header" style={styles.grow}>{label}</Text>
            {active ? <Button label={t.reset} size="sm" variant="ghost" onPress={() => choose(null)} /> : null}
            <Button label={msg.common.done} size="sm" variant="ghost" onPress={close} />
          </View>
          {showSearch ? <View style={styles.search}><TextField label={msg.common.search} value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} returnKeyType="search" /></View> : null}
          <FlatList
            data={rows}
            keyExtractor={(o) => o.value || "__all"}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text color="textMuted" style={styles.empty}>{t.noMatches}</Text>}
            renderItem={({ item }) => {
              const isAll = item.value === "";
              const isSelected = isAll ? value === null : item.value === value;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: isSelected, checked: isSelected }}
                  onPress={() => choose(isAll ? null : item.value)}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                >
                  {renderLeading && !isAll ? renderLeading(item) : null}
                  <View style={styles.grow}>
                    <Text variant={isSelected ? "bodyStrong" : "body"} numberOfLines={2}>{item.label}</Text>
                    {item.hint ? <Text variant="caption" color="textMuted" numberOfLines={1}>{item.hint}</Text> : null}
                  </View>
                  {isSelected ? <Feather name="check" size={20} color={colors.accent} /> : null}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  field: {
    minHeight: MIN_TOUCH_TARGET + space[3],
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.fieldBorder,
    backgroundColor: colors.surface,
  },
  fieldActive: { borderColor: colors.accentSolid },
  fieldText: { flex: 1, minWidth: 0 },
  dot: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: colors.accentSolid },
  dotText: { fontSize: 11, lineHeight: 14 },
  pressed: { backgroundColor: colors.background },
  keyboard: { flex: 1 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: { maxHeight: "75%", backgroundColor: colors.surface, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card, paddingTop: space[2] },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: space[1], paddingHorizontal: space[4], paddingVertical: space[2] },
  grow: { flex: 1, minWidth: 0 },
  search: { paddingHorizontal: space[4], paddingBottom: space[2] },
  row: { minHeight: MIN_TOUCH_TARGET + space[2], flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], paddingVertical: space[2], borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  empty: { padding: space[4], textAlign: "center" },
}));

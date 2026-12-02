import type { ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii } from "@/theme/tokens";
import { fonts, MAX_FONT_SCALE } from "@/theme/typography";

/**
 * The one box for who is being paid. The number sits on the top line beside "To", with
 * the whole width to itself; underneath, what the app took it to be, and the two small
 * buttons. The phone's keyboard stays down (the dial pad types here).
 */
export function ReceiverField({
  label,
  active,
  error,
  detected,
  hint,
  onChange,
  changeLabel,
  name,
  accessory,
  trailing,
  ...input
}: TextInputProps & {
  label: string;
  active: boolean;
  error?: string;
  /** "Bank account · eKash", "Merchant code"… */
  detected?: string | null;
  /** Something to check that doesn't stop the payment. */
  hint?: string;
  /** Offered when the same digits could be read another way. */
  onChange?: () => void;
  changeLabel?: string;
  /** The saved or typed name, so it is read with the number. */
  name?: string;
  accessory?: ReactNode;
  trailing?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const length = String(input.value ?? "").length;
  return (
    <View style={{ gap: 4 }}>
      <View style={[styles.box, active && styles.active, !!error && styles.invalid]}>
        <View style={styles.line}>
          <Text variant="label" color="textMuted">To</Text>
          <TextInput
            accessibilityLabel={label}
            accessibilityHint={error}
            showSoftInputOnFocus={false}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            placeholderTextColor={colors.placeholder}
            {...input}
            style={[styles.input, length > 17 && styles.long, length > 24 && styles.longer, !input.value && styles.empty]}
          />
        </View>
        {name ? <Text variant="label" color="textSecondary" numberOfLines={1}>{name}</Text> : null}
        {hint ? <Text variant="caption" color="attention" accessibilityLiveRegion="polite">{hint}</Text> : null}
        <View style={styles.foot}>
          <View style={styles.kind}>
            {detected ? (
              <View style={styles.chip}>
                <Text variant="caption" color="accent" accessibilityLiveRegion="polite">{detected}</Text>
              </View>
            ) : null}
            {onChange && changeLabel ? (
              <Pressable accessibilityRole="button" accessibilityLabel={changeLabel} onPress={onChange} hitSlop={10} style={styles.change}>
                <Text variant="caption" color="accent" style={styles.underline}>{changeLabel}</Text>
              </Pressable>
            ) : null}
          </View>
          {accessory}
          {trailing}
        </View>
      </View>
      {error ? <Text variant="caption" color="attention" accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  box: { gap: 4, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 6, borderRadius: 18, borderCurve: "continuous", borderWidth: 2, borderColor: "transparent", backgroundColor: colors.background },
  active: { borderColor: colors.accent, backgroundColor: colors.surface },
  invalid: { borderColor: colors.attention },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: { flex: 1, minWidth: 0, padding: 0, minHeight: 36, fontSize: 24, fontFamily: fonts.semibold, color: colors.textPrimary },
  long: { fontSize: 20 },
  longer: { fontSize: 16 },
  empty: { fontSize: 16, fontFamily: fonts.regular },
  foot: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 34 },
  kind: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.pill, backgroundColor: colors.accentBg },
  change: { minHeight: 28, justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
}));

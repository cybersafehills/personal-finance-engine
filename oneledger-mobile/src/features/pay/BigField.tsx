import type { ReactNode } from "react";
import { StyleSheet, TextInput, useWindowDimensions, View, type TextInputProps } from "react-native";

import { Text } from "@/components/ds";
import { fonts, MAX_FONT_SCALE } from "@/theme/typography";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

/**
 * A large box for a number the dial pad types into. The phone's keyboard stays
 * down (the pad is right there); pasting and screen readers still work.
 */
export function BigField({ label, shortLabel, active, error, accessory, trailing, prefix, ...input }: TextInputProps & { label: string; /** Used where the buttons share the label's line. */ shortLabel?: string; active: boolean; error?: string; /** A small button right beside the number. */ accessory?: ReactNode; trailing?: ReactNode; prefix?: string }) {
  const { width } = useWindowDimensions();
  // The whole number must stay readable beside the buttons: step down for long numbers and narrow phones.
  const length = String(input.value ?? "").length;
  // Too long to share a line with the buttons (a bank account): it gets the whole width.
  const stacked = !!trailing && length > 13;
  const compact = !stacked && !!trailing && (width < 390 || length > 10);
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <View style={[styles.box, stacked && styles.boxStacked, active && styles.active, !!error && styles.invalid]}>
        <View style={stacked ? styles.full : { flex: 1 }}>
          <View style={stacked ? styles.labelRow : undefined}>
            <Text variant="caption" color="textMuted" numberOfLines={1}>{stacked ? shortLabel ?? label : label}</Text>
          </View>
          <View style={styles.line}>
            {prefix ? <Text variant="heading" color="textMuted">{prefix}</Text> : null}
            <TextInput accessibilityLabel={label} accessibilityHint={error} showSoftInputOnFocus={false} maxFontSizeMultiplier={MAX_FONT_SCALE}
              placeholderTextColor={colors.placeholder} {...input} style={[styles.input, !!trailing && styles.inputBeside, compact && styles.inputCompact, stacked && (length > 22 ? styles.inputLong : styles.inputStacked), !input.value && styles.empty]} />
          </View>
        </View>
        <View style={[styles.buttons, stacked && styles.buttonsTop]}>
          {accessory}
          {trailing}
        </View>
      </View>
      {error ? <Text variant="caption" color="attention" accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 68, paddingLeft: 14, paddingRight: 6, paddingVertical: 4, borderRadius: 20, borderCurve: "continuous", borderWidth: 2, borderColor: "transparent", backgroundColor: colors.background },
  active: { borderColor: colors.accent, backgroundColor: colors.surface },
  invalid: { borderColor: colors.attention },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  inputBeside: { fontSize: 25 },
  inputCompact: { fontSize: 21 },
  inputStacked: { fontSize: 24 },
  inputLong: { fontSize: 17 },
  boxStacked: { paddingVertical: 4 },
  full: { width: "100%" },
  labelRow: { height: 44, justifyContent: "center", paddingRight: 164 },
  buttons: { flexDirection: "row", alignItems: "center", gap: 6 },
  buttonsTop: { position: "absolute", top: 4, right: 6 },
  empty: { fontSize: 17, fontFamily: fonts.regular },
  input: { flex: 1, padding: 0, minHeight: 38, fontSize: 28, fontFamily: fonts.semibold, color: colors.textPrimary },
}));

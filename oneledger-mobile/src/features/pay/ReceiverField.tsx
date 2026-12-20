import { useEffect, useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View, type TextInputInstance, type TextInputProps } from "react-native";

import { Text } from "@/components/ds";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii } from "@/theme/tokens";
import { fonts, MAX_FONT_SCALE } from "@/theme/typography";
import { useMessages } from "@/i18n/messages";

/**
 * The one box for who is being paid. The number sits on the top line beside "To", with
 * the whole width to itself; underneath, what the app took it to be, and the two small
 * buttons. The phone's keyboard stays down (the dial pad types here).
 */
export function ReceiverField({
  label,
  appearance = "default",
  leadingActions,
  active,
  error,
  detected,
  detectedLogo,
  hint,
  onChange,
  changeLabel,
  name,
  accessory,
  trailing,
  ...input
}: TextInputProps & {
  label: string;
  appearance?: "default" | "spotlight";
  leadingActions?: ReactNode;
  active: boolean;
  error?: string;
  /** "Bank account · eKash", "Merchant code"… */
  detected?: string | null;
  /** The detected network tile, shown before `detected` (an MTN or Airtel number, a merchant code). */
  detectedLogo?: React.ReactNode;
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
  const spotlight = appearance === "spotlight";
  const m = useMessages().pay;
  // The spotlight box keeps one height while typing; it grows only with the phone's text size.
  const scale = Math.min(useWindowDimensions().fontScale, MAX_FONT_SCALE);
  const field = useRef<TextInputInstance>(null);
  useEffect(() => {
    if (active && input.editable !== false) field.current?.focus();
    else field.current?.blur();
  }, [active, input.editable, input.value]);
  const length = String(input.value ?? "").length;
  return (
    <View style={{ gap: 4 }}>
      <View style={[styles.box, active && styles.active, spotlight && styles.spotlight, spotlight && active && styles.spotlightActive, !!error && styles.invalid]}>
        {spotlight ? <Text variant="caption" color="onSolid">{m.receiver.sendTo}</Text> : null}
        <View style={styles.line}>
          {!spotlight ? <Text variant="label" color="textMuted">{m.receiver.to}</Text> : null}
          <TextInput
            ref={field}
            accessibilityLabel={label}
            // Spotlight shows no read-back chip; screen readers still hear what the app took it to be.
            accessibilityHint={error ?? (spotlight ? detected ?? undefined : undefined)}
            showSoftInputOnFocus={false}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            placeholderTextColor={spotlight ? colors.onSolid : colors.placeholder}
            {...input}
            caretHidden={false}
            cursorColor={spotlight ? colors.onSolid : colors.accent}
            selectionColor={spotlight ? colors.onSolid : colors.accent}
            selection={active ? input.selection ?? { start: length, end: length } : input.selection}
            style={[styles.input, length > 17 && styles.long, length > 24 && styles.longer, !input.value && styles.empty, spotlight && styles.spotlightInput, spotlight && { height: Math.ceil(40 * scale) }]}
          />
        </View>
        {spotlight ? (
          // One fixed height whatever is typed: no read-back chip, no name, no notes inside the box.
          <View style={[styles.foot, styles.spotlightFoot, { height: Math.ceil(50 * scale) }]}>
            <View style={styles.kind}>
              {onChange && changeLabel ? (
                <Pressable accessibilityRole="button" accessibilityLabel={changeLabel} onPress={onChange} disabled={input.editable === false} hitSlop={10} style={styles.change}>
                  <Text variant="caption" color="onSolid" numberOfLines={1} style={styles.underline}>{changeLabel}</Text>
                </Pressable>
              ) : null}
            </View>
            {leadingActions}
            {accessory}
            {trailing}
          </View>
        ) : (
          <>
            {name ? <Text variant="label" color="textSecondary" numberOfLines={1}>{name}</Text> : null}
            {hint ? <Text variant="caption" color="attention" accessibilityLiveRegion="polite">{hint}</Text> : null}
            <View style={styles.foot}>
              <View style={styles.kind}>
                {detected ? (
                  <View style={[styles.chip, !!detectedLogo && styles.chipWithLogo]}>
                    {detectedLogo}
                    <Text variant="caption" color="accent" accessibilityLiveRegion="polite">{detected}</Text>
                  </View>
                ) : null}
                {onChange && changeLabel ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={changeLabel} onPress={onChange} disabled={input.editable === false} hitSlop={10} style={styles.change}>
                    <Text variant="caption" color="accent" style={styles.underline}>{changeLabel}</Text>
                  </Pressable>
                ) : null}
              </View>
              {leadingActions}
              {accessory}
              {trailing}
            </View>
          </>
        )}
      </View>
      {spotlight && hint ? <Text variant="caption" color="attention" accessibilityLiveRegion="polite">{hint}</Text> : null}
      {error ? <Text variant="caption" color="attention" accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  chipWithLogo: { flexDirection: "row", alignItems: "center", gap: 6 },
  spotlight: { backgroundColor: colors.homeGradientStart, borderColor: colors.homeGradientStart, borderRadius: 24, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, gap: 6 },
  spotlightActive: { borderColor: colors.homeGradientEnd },
  spotlightInput: { color: colors.onSolid },
  spotlightFoot: { flexWrap: "nowrap", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.25)", paddingTop: 6 },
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

import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Text } from "@/components/ds";
import { radii } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

const ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "delete"]] as const;
/** For USSD codes: * and # share one key, so delete keeps its place under the thumb. */
const SYMBOL_ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["symbols", "0", "delete"]] as const;

/** The on-screen dial pad for numbers, merchant codes and amounts. It only types: it never dials. */
export function Keypad({ onDigit, onDelete, onClear, disabled = false, onLetters, symbols = false, symbolsDisabled = false, restored = false, onDiscard }: { onDigit(d: string): void; onDelete(): void; onClear(): void; disabled?: boolean; /** Fills the empty cell with "ABC", for account IDs with letters. */ onLetters?: () => void; /** Puts the * and # key on the last row. */ symbols?: boolean; /** Dims that key while the pad types an amount. */ symbolsDisabled?: boolean; /** A recovered draft: delete becomes "discard", so one digit is never cut from it unnoticed. */ restored?: boolean; /** Holding delete (or tapping it on a recovered draft) clears the whole payment. */ onDiscard?(): void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const m = useMessages().pay;
  // Shorter keys on short phones (still above the 44pt touch floor with the row spacing).
  const { height } = useWindowDimensions();
  const keyHeight = height < 740 ? 44 : 48;
  const [choosing, setChoosing] = useState(false);
  const symbolsOff = disabled || symbolsDisabled;
  const press = (key: string) => {
    setChoosing(false);
    if (key !== "delete") return onDigit(key);
    if (restored && onDiscard) return onDiscard();
    onDelete();
  };
  return (
    <View testID="pay-keypad" style={styles.pad}>
      {(symbols ? SYMBOL_ROWS : ROWS).map((row, i) => (
        <View key={i} style={styles.row}>
          {row.map((key, j) =>
            key === "" ? (
              onLetters ? (
                <Pressable key="blank" accessibilityRole="button" accessibilityLabel={m.keypad.letters} disabled={disabled} onPress={onLetters} style={({ pressed }) => [styles.key, { height: keyHeight }, pressed && styles.pressed]}>
                  <Text variant="bodyStrong" color="textMuted">ABC</Text>
                </Pressable>
              ) : (
                <View key="blank" style={[styles.key, { height: keyHeight }]} />
              )
            ) : key === "symbols" ? (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={m.keypad.symbols}
                accessibilityState={{ expanded: choosing && !symbolsOff, disabled: symbolsOff }}
                disabled={symbolsOff}
                onPress={() => setChoosing((open) => !open)}
                style={({ pressed }) => [styles.key, { height: keyHeight }, (pressed || (choosing && !symbolsOff)) && styles.pressed, symbolsDisabled && styles.dim]}
              >
                <Text style={styles.digit}>*</Text>
                {/* Says there is more behind this key, without showing a second sign. */}
                <View style={styles.more}>{[0, 1, 2].map((dot) => <View key={dot} style={styles.dot} />)}</View>
              </Pressable>
            ) : (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={key === "delete" ? (restored ? m.keypad.discardDraft : m.keypad.deleteDigit) : key}
                accessibilityHint={key === "delete" ? (restored ? m.keypad.discardDraftHint : onDiscard ? m.keypad.discardHint : m.keypad.holdToClear) : undefined}
                disabled={disabled}
                onPress={() => press(key)}
                onLongPress={key === "delete" ? onDiscard ?? onClear : undefined}
                style={({ pressed }) => [styles.key, { height: keyHeight }, pressed && styles.pressed]}
              >
                {key === "delete" ? <Feather name={restored ? "trash-2" : "delete"} size={24} color={colors.textPrimary} /> : <Text style={styles.digit}>{key}</Text>}
              </Pressable>
            ),
          )}
        </View>
      ))}
      {choosing && !symbolsOff ? (
        <View style={[styles.choices, { bottom: keyHeight + 4 }]}>
          {(["*", "#"] as const).map((sign) => (
            <Pressable
              key={sign}
              accessibilityRole="button"
              accessibilityLabel={sign === "*" ? m.keypad.star : m.keypad.hash}
              onPress={() => press(sign)}
              style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
            >
              <Text style={styles.digit}>{sign}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  pad: { gap: 2 },
  row: { flexDirection: "row", gap: 8 },
  key: { flex: 1, borderRadius: radii.pill, alignItems: "center", justifyContent: "center" },
  pressed: { backgroundColor: colors.background },
  dim: { opacity: 0.35 },
  more: { position: "absolute", bottom: 3, flexDirection: "row", gap: 3 },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.textMuted },
  // Inside the pad's own bounds, so Android receives the taps.
  choices: { position: "absolute", left: 0, flexDirection: "row", gap: 4, padding: 4, borderRadius: radii.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong },
  choice: { width: 56, height: 52, borderRadius: radii.pill, alignItems: "center", justifyContent: "center" },
  // The platform font (Geist, from the text variant), just larger.
  digit: { fontSize: 30, lineHeight: 38 },
}));

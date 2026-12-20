import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Text } from "@/components/ds";
import { radii } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

const ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "delete"]] as const;
/** The phone's own layout: * and # beside 0, with delete moved beside the main button. */
const SYMBOL_ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["*", "0", "#"]] as const;

/** The on-screen dial pad for numbers, merchant codes and amounts. It only types: it never dials. */
export function Keypad({ onDigit, onDelete, onClear, disabled = false, onLetters, symbols = false, symbolsDisabled = false }: { onDigit(d: string): void; onDelete(): void; onClear(): void; disabled?: boolean; /** Fills the empty cell with "ABC", for account IDs with letters. */ onLetters?: () => void; /** The phone's layout: * 0 # on the last row; the caller draws delete. */ symbols?: boolean; /** Dims * and # while the pad types an amount. */ symbolsDisabled?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const m = useMessages().pay;
  // Shorter keys on short phones (still above the 44pt touch floor with the row spacing).
  const { height } = useWindowDimensions();
  const keyHeight = height < 740 ? 44 : 48;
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
            ) : (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={key === "delete" ? m.keypad.deleteDigit : key === "*" ? m.keypad.star : key === "#" ? m.keypad.hash : key}
                accessibilityHint={key === "delete" ? m.keypad.holdToClear : undefined}
                disabled={disabled || (symbolsDisabled && (key === "*" || key === "#"))}
                onPress={() => (key === "delete" ? onDelete() : onDigit(key))}
                onLongPress={key === "delete" ? onClear : undefined}
                style={({ pressed }) => [styles.key, { height: keyHeight }, pressed && styles.pressed, symbolsDisabled && (key === "*" || key === "#") && styles.dim]}
              >
                {key === "delete" ? <Feather name="delete" size={24} color={colors.textPrimary} /> : <Text style={styles.digit}>{key}</Text>}
              </Pressable>
            ),
          )}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  pad: { gap: 2 },
  row: { flexDirection: "row", gap: 8 },
  key: { flex: 1, borderRadius: radii.pill, alignItems: "center", justifyContent: "center" },
  pressed: { backgroundColor: colors.background },
  dim: { opacity: 0.35 },
  // The platform font (Geist, from the text variant), just larger.
  digit: { fontSize: 30, lineHeight: 38 },
}));

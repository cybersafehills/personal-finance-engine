import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import Animated, { StretchInX, ReduceMotion } from "react-native-reanimated";

import { Text } from "@/components/ds";
import { radii } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

const ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "delete"]] as const;
/** For USSD codes: delete stays under the thumb until a * starts a code, then # takes its place. */
// The turn is flat (StretchInX): a 3D flip leaves a tilted layer on iOS that cuts off what is below it.
const SYMBOL_ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["*", "0", "corner"]] as const;

/** The on-screen dial pad for numbers, merchant codes and amounts. It only types: it never dials. */
export function Keypad({ onDigit, onDelete, onClear, disabled = false, onLetters, symbols = false, symbolsDisabled = false, hashKey = false, restored = false, binLabel, onBin, onDiscard }: { onDigit(d: string): void; onDelete(): void; onClear(): void; disabled?: boolean; /** Fills the empty cell with "ABC", for account IDs with letters. */ onLetters?: () => void; /** Puts * on the last row, beside 0. */ symbols?: boolean; /** Dims * while the pad types an amount. */ symbolsDisabled?: boolean; /** Turns the bottom-right key from delete into #; the caller then draws delete elsewhere. */ hashKey?: boolean; /** Delete becomes a bin (a recovered draft, or a box filled in one go), so one digit is never cut from it unnoticed. */ restored?: boolean; /** What the bin clears, when it is not a recovered draft. */ binLabel?: string; /** What a tap on the bin does; the draft is discarded without it. */ onBin?(): void; /** Holding delete (or tapping it on a recovered draft) clears the whole payment. */ onDiscard?(): void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const m = useMessages().pay;
  // Shorter keys on short phones (still above the 44pt touch floor with the row spacing).
  const { height } = useWindowDimensions();
  const keyHeight = height < 740 ? 44 : 48;
  // The corner key flips when it changes, but not when the pad first appears.
  const [firstHash] = useState(hashKey);
  const [turned, setTurned] = useState(false);
  if (!turned && hashKey !== firstHash) setTurned(true);
  const press = (key: string) => {
    if (key !== "delete") return onDigit(key);
    if (restored && (onBin ?? onDiscard)) return (onBin ?? onDiscard)?.();
    onDelete();
  };
  return (
    <View testID="pay-keypad" style={styles.pad}>
      {(symbols ? SYMBOL_ROWS : ROWS).map((row, i) => (
        <View key={i} style={styles.row}>
          {row.map((cell) => {
            if (cell === "") {
              return onLetters ? (
                <Pressable key="blank" accessibilityRole="button" accessibilityLabel={m.keypad.letters} disabled={disabled} onPress={onLetters} style={({ pressed }) => [styles.key, { height: keyHeight }, pressed && styles.pressed]}>
                  <Text variant="bodyStrong" color="textMuted">ABC</Text>
                </Pressable>
              ) : (
                <View key="blank" style={[styles.key, { height: keyHeight }]} />
              );
            }
            const key = cell === "corner" ? (hashKey ? "#" : "delete") : cell;
            const off = symbolsDisabled && (key === "*" || key === "#");
            const face = key === "delete" ? <Feather name={restored ? "trash-2" : "delete"} size={24} color={colors.textPrimary} /> : <Text style={styles.digit}>{key}</Text>;
            return (
              <Pressable
                key={cell}
                accessibilityRole="button"
                accessibilityLabel={key === "delete" ? (restored ? binLabel ?? m.keypad.discardDraft : m.keypad.deleteDigit) : key === "*" ? m.keypad.star : key === "#" ? m.keypad.hash : key}
                accessibilityHint={key === "delete" ? (restored ? (binLabel ? undefined : m.keypad.discardDraftHint) : onDiscard ? m.keypad.discardHint : m.keypad.holdToClear) : undefined}
                disabled={disabled || off}
                onPress={() => press(key)}
                onLongPress={key === "delete" ? onDiscard ?? onClear : undefined}
                style={({ pressed }) => [styles.key, { height: keyHeight }, pressed && styles.pressed, off && styles.dim]}
              >
                {cell === "corner" && symbols ? (
                  <Animated.View key={key} entering={turned ? StretchInX.duration(260).reduceMotion(ReduceMotion.System) : undefined}>{face}</Animated.View>
                ) : face}
              </Pressable>
            );
          })}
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

import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, View } from "react-native";

import { Button, Text } from "@/components/ds";
import { FLOATING_SHADOW, space } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

/** Long enough to read, and for VoiceOver to finish saying it. */
export const SAVED_MESSAGE_MS = 6000;

/** What floats at the foot of a page of edits: what happened, and Save while there is something to save. */
export function SaveFooter({ label, message, succeeded, showSave, busy, disabled, onSave }: {
  label: string; message: string | null; succeeded: boolean; showSave: boolean; busy: boolean; disabled?: boolean; onSave(): void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <>
      {message ? (
        <View style={styles.message}>
          <Feather name={succeeded ? "check-circle" : "alert-circle"} size={18} color={succeeded ? colors.moneyPositive : colors.attention} />
          <Text variant="label" accessibilityRole="alert" accessibilityLiveRegion="polite" color={succeeded ? "moneyPositive" : "attention"} style={styles.messageText}>{message}</Text>
        </View>
      ) : null}
      {showSave ? <Button label={label} size="pinned" fullWidth loading={busy} disabled={disabled} onPress={onSave} /> : null}
    </>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  // The page runs behind it, so it carries its own surface.
  message: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 48, paddingHorizontal: space[4], paddingVertical: space[2], borderRadius: 24, borderCurve: "continuous", backgroundColor: colors.surface, boxShadow: FLOATING_SHADOW },
  messageText: { flex: 1 },
}));

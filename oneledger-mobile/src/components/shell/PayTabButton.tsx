import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { useMinimalMode } from "@/features/app-experience/MinimalTheme";
import { FLOATING_SHADOW } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

// The raised, round Pay button in the middle of the bottom bar (the web's elevated centre
// trigger). Tracking orange in Classic; in Minimal it is the ink colour (black in light,
// white in dark) with the icon reversed out. A tap opens the Pay sheet. A hold, when one is set
// (`onHold`), jumps straight to the chosen action after `holdMs`.
export function PayTabButton({
  onPress,
  onHold,
  holdMs = 500,
  hint: hintProp,
  floating = false,
}: {
  onPress: () => void;
  onHold?: () => void;
  holdMs?: number;
  hint?: string;
  floating?: boolean;
}) {
  const styles = useStyles();
  const t = useMessages().insights.shell;
  const { colors } = useTheme();
  const minimal = useMinimalMode();
  return (
    <View style={floating ? styles.floatingSlot : styles.slot}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t.pay}
        accessibilityHint={hintProp ?? t.payHint}
        onPress={onPress}
        onLongPress={onHold}
        delayLongPress={holdMs}
        style={(pressed) => [styles.circle, floating && styles.floatingCircle, minimal && { backgroundColor: colors.textPrimary }, pressed && { opacity: 0.88 }]}
      >
        <Feather name="send" size={20} color={minimal ? colors.background : colors.onSolid} />
      </PressableScale>
      {floating ? null : <Text variant="caption" color="textPrimary" style={styles.label}>
        {t.pay}
      </Text>}
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  floatingSlot:{width:48,height:48},
  floatingCircle:{marginTop:0},
  slot: { flex: 1, alignItems: "center", justifyContent: "flex-start" },
  circle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginTop: -14,
    backgroundColor: colors.payStart,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: FLOATING_SHADOW,
  },
  label: { marginTop: 2, fontSize: 11, lineHeight: 14 },
}));

import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, View } from "react-native";

import { radii } from "@/theme/tokens";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

/** A check on the corner of the chosen option, so the choice never relies on colour. */
export function SelectedBadge() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View testID="selected-badge" pointerEvents="none" style={styles.badge}>
      <Feather name="check" size={11} color={colors.onSolid} />
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  badge: {
    position: "absolute",
    top: -5,
    right: -5,
    width: 18,
    height: 18,
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.accentSolid,
    alignItems: "center",
    justifyContent: "center",
  },
}));

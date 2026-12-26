import Feather from "@expo/vector-icons/Feather";
import { StyleSheet, View } from "react-native";

import { Card, Text } from "@/components/ds";
import { useMessages } from "@/i18n/messages";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

import { CAPTURE_SHORTCUT_NAME } from "./shortcuts";
import { ShortcutsMark } from "./ShortcutsWalkthrough";

// Pictures of what the person is about to see in Apple's screens, so each
// step can be recognised without reading much. Nothing here is tappable.

export function ShortcutTile() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.tile}>
      <ShortcutsMark size={24} color={colors.onSolid} />
      <Text variant="bodyStrong" color="onSolid">{CAPTURE_SHORTCUT_NAME}</Text>
    </View>
  );
}

export function PermissionPreview() {
  const styles = useStyles();
  const m = useMessages();
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong" style={styles.centered}>Connect this iPhone?</Text>
      <View style={styles.choices}>
        <View style={styles.choice}><Text variant="bodyStrong">{m.common.cancel}</Text></View>
        <View style={[styles.choice, styles.confirm]}><Text variant="bodyStrong" color="onSolid">OK</Text></View>
      </View>
    </Card>
  );
}

export function AutomationPreview() {
  const styles = useStyles();
  const { colors } = useTheme();
  const m = useMessages();
  return (
    <Card style={styles.automation}>
      <Feather name="message-circle" size={24} color={colors.moneyPositive} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{m.connect.iphone.whenMessage}</Text>
        <Text variant="caption" color="textMuted">{CAPTURE_SHORTCUT_NAME}</Text>
      </View>
      <View style={styles.switchTrack}><View style={styles.switchThumb} /></View>
    </Card>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  tile: {
    alignSelf: "flex-start",
    width: 168,
    minHeight: 96,
    padding: space[4],
    justifyContent: "space-between",
    gap: space[3],
    borderRadius: radii.card,
    borderCurve: "continuous",
    backgroundColor: colors.accentSolid,
  },
  centered: { textAlign: "center" },
  choices: { flexDirection: "row", gap: space[3] },
  choice: {
    flex: 1,
    alignItems: "center",
    paddingVertical: space[2],
    borderRadius: radii.pill,
    backgroundColor: colors.background,
  },
  confirm: { backgroundColor: colors.accentSolid },
  automation: { flexDirection: "row", alignItems: "center", gap: space[3] },
  switchTrack: {
    width: 51,
    height: 31,
    borderRadius: radii.pill,
    padding: 2,
    alignItems: "flex-end",
    backgroundColor: colors.moneyPositiveSolid,
  },
  switchThumb: { width: 27, height: 27, borderRadius: radii.pill, backgroundColor: colors.onSolid },
}));

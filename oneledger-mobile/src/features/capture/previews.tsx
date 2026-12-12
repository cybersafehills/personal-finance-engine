import { StyleSheet, View } from "react-native";

import { Card, Text } from "@/components/ds";
import { makeStyles } from "@/theme/ThemeProvider";
import { radii, space } from "@/theme/tokens";

// Pictures of what the person is about to see in Android's settings, so the
// step can be recognised without reading much. Illustrative only: the exact
// layout differs between phone makers. Nothing here is tappable.

export function AccessSwitchPreview() {
  const styles = useStyles();
  return (
    <Card style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">OneLedger</Text>
        <Text variant="caption" color="textMuted">Notification access</Text>
      </View>
      <View style={styles.switchTrack}><View style={styles.switchThumb} /></View>
    </Card>
  );
}

export function AccessConfirmPreview() {
  const styles = useStyles();
  return (
    <Card style={{ gap: space[3] }}>
      <Text variant="bodyStrong" style={styles.centered}>Allow notification access?</Text>
      <View style={styles.choices}>
        <View style={styles.choice}><Text variant="bodyStrong">Deny</Text></View>
        <View style={[styles.choice, styles.confirm]}><Text variant="bodyStrong" color="onSolid">Allow</Text></View>
      </View>
    </Card>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  switchTrack: {
    width: 52,
    height: 32,
    borderRadius: radii.pill,
    padding: 4,
    alignItems: "flex-end",
    backgroundColor: colors.moneyPositiveSolid,
  },
  switchThumb: { width: 24, height: 24, borderRadius: radii.pill, backgroundColor: colors.onSolid },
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
}));

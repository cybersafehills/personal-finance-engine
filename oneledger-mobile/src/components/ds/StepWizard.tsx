import { StyleSheet, View } from "react-native";

import { radii, space } from "@/theme/tokens";

import { Text } from "./Text";
import { makeStyles } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

/**
 * "Step N of M" progress chrome for guided flows. Presentational: the
 * caller owns which step is current (usually derived from real state).
 * Progress is stated in text; the bar only reinforces it.
 */
export function StepWizard({
  current,
  total,
  title,
}: {
  /** 1-based. */
  current: number;
  total: number;
  title: string;
}) {
  const styles = useStyles();
  const t = useMessages();
  return (
    <View
      style={styles.wrap}
      accessibilityRole="progressbar"
      accessibilityLabel={t.insights.ds.stepA11y(current, total, title)}
      accessibilityValue={{ min: 1, max: total, now: current }}
    >
      <Text variant="caption" color="textMuted">
        {t.insights.ds.stepOf(current, total)}
      </Text>
      <Text variant="heading">{title}</Text>
      <View style={styles.track}>
        {Array.from({ length: total }, (_, index) => (
          <View
            key={index}
            style={[styles.segment, index < current && styles.segmentDone]}
          />
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  wrap: { gap: space[1] },
  track: { flexDirection: "row", gap: space[1], marginTop: space[2] },
  segment: {
    flex: 1,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.borderStrong,
  },
  segmentDone: { backgroundColor: colors.accentSolid },
}));

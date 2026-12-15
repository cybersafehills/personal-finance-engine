import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { radii } from "@/theme/tokens";
import { makeStyles } from "@/theme/ThemeProvider";

// Placeholders that take the same space as the thing that will replace them, so a
// screen has its full shape on the first frame and nothing shifts when data
// arrives. Deliberately static (no shimmer): it is calm, costs nothing, and needs
// no reduced-motion branch.

/** One block of reserved space. Hidden from screen readers; the screen announces loading itself. */
export function SkeletonBlock({ height, width = "100%", radius = radii.control, style, testID }: {
  testID?: string;
  height: number;
  width?: number | `${number}%`;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.block, { height, width, borderRadius: radius }, style]}
    />
  );
}

/** Grouped-list stand-in: one rounded surface per entry, `rows` rows tall (66pt, like a menu row). */
export function SkeletonMenu({ groups, testID }: { groups: readonly number[]; testID?: string }) {
  const styles = useStyles();
  return (
    <View testID={testID} accessible accessibilityLabel="Loading" accessibilityRole="progressbar" style={styles.menu}>
      {groups.map((rows, index) => (
        <SkeletonBlock key={index} height={rows * SKELETON_ROW_HEIGHT} radius={28} />
      ))}
    </View>
  );
}

export const SKELETON_ROW_HEIGHT = 66;

const useStyles = makeStyles((c) => StyleSheet.create({
  block: { backgroundColor: c.borderSubtle, opacity: 0.55 },
  menu: { gap: 16 },
}));


import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { radii } from "@/theme/tokens";
import { makeStyles } from "@/theme/ThemeProvider";
import { useMessages } from "@/i18n/messages";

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
  const loading = useMessages().insights.ds.loading;
  return (
    <View testID={testID} accessible accessibilityLabel={loading} accessibilityRole="progressbar" style={styles.menu}>
      {groups.map((rows, index) => (
        <SkeletonBlock key={index} height={rows * SKELETON_ROW_HEIGHT} radius={28} />
      ))}
    </View>
  );
}

export const SKELETON_ROW_HEIGHT = 66;

/** List stand-in: `count` rows of avatar + two text lines, `rowHeight` tall (64 matches a compact transaction row). */
export function SkeletonRows({ count, rowHeight = 64, testID, label: labelProp }: { count: number; rowHeight?: number; testID?: string; label?: string }) {
  const styles = useStyles();
  const fallback = useMessages().insights.ds.loading;
  const label = labelProp ?? fallback;
  return (
    <View testID={testID} accessible accessibilityLabel={label} accessibilityRole="progressbar" accessibilityState={{ busy: true }}>
      {Array.from({ length: count }, (_, index) => (
        <View key={index} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.row, { height: rowHeight }]}>
          <SkeletonBlock height={40} width={40} radius={20} />
          <View style={styles.lines}>
            <SkeletonBlock height={12} width="55%" radius={4} />
            <SkeletonBlock height={10} width="30%" radius={4} />
          </View>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => StyleSheet.create({
  block: { backgroundColor: c.borderSubtle, opacity: 0.55 },
  menu: { gap: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  lines: { flex: 1, gap: 8 },
}));


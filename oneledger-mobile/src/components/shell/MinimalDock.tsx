import Feather from "@expo/vector-icons/Feather";
import { router, usePathname } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableScale } from "@/components/ds/PressableScale";
import { Text } from "@/components/ds/Text";
import { haptic } from "@/motion/haptics";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { DOCK_BODY, dockBottomGap } from "./dockClearance";

type IconName = React.ComponentProps<typeof Feather>["name"];

/**
 * Minimal mode's three tabs. Activity sits in the middle, under the floating orange Pay
 * button (NavigationChrome's GlobalPayButton), which is not part of the bar.
 * The first tab is Home for now: the start screen with search, Scan to pay and recent people.
 */
export const MINIMAL_TABS: readonly { path: "/" | "/transactions" | "/more"; label: string; icon: IconName }[] = [
  { path: "/", label: "Home", icon: "home" },
  { path: "/transactions", label: "Activity", icon: "list" },
  { path: "/more", label: "More", icon: "more-horizontal" },
];

const isSelected = (tab: string, path: string) => (tab === "/" ? path === "/" || path === "/index" : path === tab);

/**
 * A plain bar across the bottom: icon over label, the selected tab in the text colour
 * with a small accent dot. Same height as the Classic dock, so screens' bottom
 * clearance (dockClearance.ts) stays right.
 */
export function MinimalDock() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  return (
    <View accessibilityRole="tablist" accessibilityLabel="Main navigation" style={[styles.bar, { height: DOCK_BODY + dockBottomGap(insets.bottom), paddingLeft: insets.left, paddingRight: insets.right }]}>
      {MINIMAL_TABS.map((tab) => {
        const selected = isSelected(tab.path, path);
        const ink = selected ? colors.textPrimary : colors.textMuted;
        return (
          <PressableScale
            key={tab.path}
            testID={`minimal-tab-${tab.label.toLowerCase()}`}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => {
              if (selected) return;
              haptic("selection");
              router.navigate(tab.path);
            }}
            style={styles.tab}
          >
            <Feather name={tab.icon} size={22} color={ink} />
            <Text variant="caption" style={[styles.label, { color: ink }]}>{tab.label}</Text>
            <View style={[styles.dot, { backgroundColor: selected ? colors.accent : "transparent" }]} />
          </PressableScale>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    bar: {
      flexDirection: "row",
      paddingTop: 8,
      backgroundColor: colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSubtle,
    },
    tab: { flex: 1, minHeight: 44, alignItems: "center", gap: 3, paddingTop: 4 },
    label: { fontSize: 12, lineHeight: 15 },
    dot: { width: 4, height: 4, borderRadius: 2 },
  }),
);

import Feather from "@expo/vector-icons/Feather";
import { router, usePathname } from "expo-router";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableScale } from "@/components/ds/PressableScale";
import { Text } from "@/components/ds/Text";
import { haptic } from "@/motion/haptics";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { DOCK_BODY, dockBottomGap } from "./dockClearance";
import { DOCK_SLOTS, classicCentre, dockSide, minimalCentre, popIn, slideFrom, surfaceIn } from "./dockMorph";
import { useMotionReduced } from "@/motion/preferences";

type IconName = React.ComponentProps<typeof Feather>["name"];

/**
 * Minimal mode's three tabs. Activity sits in the middle, under the floating orange Pay
 * button (NavigationChrome's GlobalPayButton), which is not part of the bar.
 * The first tab is Home for now: the start screen with search, Scan to pay and recent people.
 */
export const MINIMAL_TABS: readonly { path: "/" | "/transactions" | "/more"; label: string; icon: IconName; route: "index" | "transactions" | "more" }[] = [
  { path: "/", label: "Home", icon: "home", route: "index" },
  { path: "/transactions", label: "Activity", icon: "list", route: "transactions" },
  { path: "/more", label: "More", icon: "more-horizontal", route: "more" },
];

const isSelected = (tab: string, path: string) => (tab === "/" ? path === "/" || path === "/index" : path === tab);

/**
 * A floating bar, like Classic's dock: a rounded strip held above the bottom edge, icon
 * over label, the selected tab in the text colour with a small dot. It takes the same
 * space as the Classic dock, so screens' bottom clearance (dockClearance.ts) stays right.
 */
export function MinimalDock({ arriving = false }: { arriving?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useMotionReduced();
  const path = usePathname();
  return (
    <View pointerEvents="box-none" style={{ height: DOCK_BODY + dockBottomGap(insets.bottom) }}>
      <Animated.View pointerEvents="none" entering={arriving ? surfaceIn(reduced) : undefined} style={[styles.surface, { left: dockSide(insets), right: dockSide(insets) }]} />
      {/* Arriving from Classic: Plan has no place here, so it shrinks away where it stood. */}
      {arriving && !reduced ? (
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.ghost, { left: classicCentre(DOCK_SLOTS.plan.classic, width, insets) - 30 }, {
            animationName: { from: { opacity: 1, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale: 0.82 }] } },
            animationDuration: 300, animationTimingFunction: cubicBezier(0.23, 1, 0.32, 1), animationFillMode: "forwards",
          }]}>
          <Feather name="target" size={22} color={colors.textMuted} />
          <Text variant="caption" style={[styles.label, { color: colors.textMuted }]}>Plan</Text>
        </Animated.View>
      ) : null}
      <View accessibilityRole="tablist" accessibilityLabel="Main navigation" style={[styles.bar, { left: dockSide(insets), right: dockSide(insets) }]}>
      {MINIMAL_TABS.map((tab, slot) => {
        const selected = isSelected(tab.path, path);
        const ink = selected ? colors.textPrimary : colors.textMuted;
        const dx = classicCentre(DOCK_SLOTS[tab.route].classic, width, insets) - minimalCentre(slot, width, insets);
        return (
          <Animated.View key={tab.path} style={styles.slot} entering={arriving ? (Math.abs(dx) < 1 ? popIn(0, reduced) : slideFrom(dx, slot * 30, reduced)) : undefined}>
          <PressableScale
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
          </Animated.View>
        );
      })}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    bar: { position: "absolute", top: 8, height: 64, flexDirection: "row", paddingTop: 8 },
    // Solid, like Classic's dock: content passing behind must not read through as clutter.
    surface: { position: "absolute", top: 8, height: 64, borderRadius: 22, borderCurve: "continuous", backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderSubtle, boxShadow: "0 4px 16px rgba(0, 0, 0, 0.10)" },
    ghost: { position: "absolute", top: 12, width: 60, alignItems: "center", gap: 3 },
    slot: { flex: 1 },
    tab: { flex: 1, minHeight: 44, alignItems: "center", gap: 3 },
    label: { fontSize: 12, lineHeight: 15 },
    dot: { width: 4, height: 4, borderRadius: 2 },
  }),
);

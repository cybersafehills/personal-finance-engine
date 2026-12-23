import Feather from "@expo/vector-icons/Feather";
import { router, usePathname } from "expo-router";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { cubicBezier, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { GlassSurface } from "@/components/ds/GlassSurface";
import { PressableScale } from "@/components/ds/PressableScale";
import { Text } from "@/components/ds/Text";
import { haptic } from "@/motion/haptics";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";

import { DOCK_BODY, dockBottomGap } from "./dockClearance";
import { useNavigationChrome } from "./NavigationChromeContext";
import { DOCK_SLOTS, classicCentre, dockSide, minimalCentre, popIn, slideFrom, surfaceIn } from "./dockMorph";
import { useMotionReduced } from "@/motion/preferences";
import { useMessages } from "@/i18n/messages";

type IconName = React.ComponentProps<typeof Feather>["name"];

/**
 * Minimal mode's three tabs. Activity sits in the middle, under the floating black-or-white Pay
 * button (NavigationChrome's GlobalPayButton), which is not part of the bar.
 * The first tab is Home for now: the start screen with search, Scan to pay and recent people.
 */
// `id` names the tab in tests and picks its words from the catalog (insights.shell).
export const MINIMAL_TABS: readonly { path: "/" | "/transactions" | "/more"; id: "home" | "activity" | "more"; icon: IconName; route: "index" | "transactions" | "more" }[] = [
  { path: "/", id: "home", icon: "home", route: "index" },
  { path: "/transactions", id: "activity", icon: "list", route: "transactions" },
  { path: "/more", id: "more", icon: "more-horizontal", route: "more" },
];

/** Room the shrunk bar leaves on its right for the Pay button (48) and a gap. */
export const MINIMAL_PAY_ROOM = 64;

/** More tint than Classic's dock in light: the unselected labels here are grey. Measured, see docs/design/liquid-glass.md. */
export const MINIMAL_GLASS_TINT = { light: 0.6, dark: 0.6 } as const;

const isSelected = (tab: string, path: string) => (tab === "/" ? path === "/" || path === "/index" : path === tab);

/**
 * A floating bar, like Classic's dock: a rounded strip held above the bottom edge, icon
 * over label, the selected tab in the text colour with a small dot. It takes the same
 * space as the Classic dock, so screens' bottom clearance (dockClearance.ts) stays right.
 */
export function MinimalDock({ arriving = false }: { arriving?: boolean }) {
  const styles = useStyles();
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useMotionReduced();
  const path = usePathname();
  const { compactProgress } = useNavigationChrome();
  const t = useMessages().insights.shell;
  const barWidth = width - dockSide(insets) * 2;
  // Scrolling down: the bar shrinks toward the left, leaving room on its right for Pay
  // (NavigationChrome moves it there in the same motion). Driven by the same progress, so
  // the two never drift apart, and it runs on the UI thread.
  const shrink = useAnimatedStyle(() => {
    const c = compactProgress?.get() ?? 0;
    const scale = 1 - (MINIMAL_PAY_ROOM / barWidth) * c;
    return { transform: [{ translateX: (-MINIMAL_PAY_ROOM / 2) * c }, { scale }] };
  });
  const labelFade = useAnimatedStyle(() => ({ opacity: 1 - (compactProgress?.get() ?? 0) }));
  const iconDrop = useAnimatedStyle(() => ({ transform: [{ translateY: 11 * (compactProgress?.get() ?? 0) }] }));
  return (
    <View pointerEvents="box-none" style={{ height: DOCK_BODY + dockBottomGap(insets.bottom) }}>
      {/* On black, the page fades out under the bar so rows never collide with it. Light pages
          differ in colour (More is off-white), and the bar already stands out there. */}
      {isDark ? <Svg pointerEvents="none" accessible={false} style={styles.fade} preserveAspectRatio="none" viewBox="0 0 1 1">
        <Defs>
          <LinearGradient id="minimal-dock-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.background} stopOpacity={0} />
            <Stop offset="0.55" stopColor={colors.background} stopOpacity={0.85} />
            <Stop offset="1" stopColor={colors.background} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={1} height={1} fill="url(#minimal-dock-fade)" />
      </Svg> : null}
      <Animated.View pointerEvents="box-none" style={[styles.frame, { left: dockSide(insets), right: dockSide(insets) }, shrink]}>
      {/* White glass on a white page has no edge of its own, so light gets a ring. Dark glass draws its own rim. */}
      <Animated.View pointerEvents="none" entering={arriving ? surfaceIn(reduced) : undefined} style={StyleSheet.absoluteFill}>
        <GlassSurface radius={22} tint={MINIMAL_GLASS_TINT} shadow={isDark ? undefined : `0 0 0 1px ${colors.borderStrong}, 0 4px 16px rgba(0, 0, 0, 0.12)`} testID="dock-surface" solid={styles.surface} />
      </Animated.View>
      {/* Arriving from Classic: Plan has no place here, so it shrinks away where it stood. */}
      {arriving && !reduced ? (
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.ghost, { left: classicCentre(DOCK_SLOTS.plan.classic, width, insets) - 30 }, {
            animationName: { from: { opacity: 1, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale: 0.82 }] } },
            animationDuration: 300, animationTimingFunction: cubicBezier(0.23, 1, 0.32, 1), animationFillMode: "forwards",
          }]}>
          <Feather name="target" size={22} color={colors.textMuted} />
          <Text variant="caption" style={[styles.label, { color: colors.textMuted }]}>{t.plan}</Text>
        </Animated.View>
      ) : null}
      <View accessibilityRole="tablist" accessibilityLabel={t.mainNavigation} style={styles.bar}>
      {MINIMAL_TABS.map((tab, slot) => {
        const selected = isSelected(tab.path, path);
        const ink = selected ? colors.textPrimary : colors.textMuted;
        const dx = classicCentre(DOCK_SLOTS[tab.route].classic, width, insets) - minimalCentre(slot, width, insets);
        return (
          <Animated.View key={tab.path} style={styles.slot} entering={arriving ? (Math.abs(dx) < 1 ? popIn(0, reduced) : slideFrom(dx, slot * 30, reduced)) : undefined}>
          <PressableScale
            testID={`minimal-tab-${tab.id}`}
            accessibilityRole="tab"
            accessibilityLabel={t[tab.id]}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => {
              if (selected) return;
              haptic("selection");
              router.navigate(tab.path);
            }}
            style={styles.tab}
          >
            <Animated.View style={iconDrop}>
              <Feather name={tab.icon} size={22} color={ink} />
            </Animated.View>
            {/* Shrunk while scrolling: the words go, the icons stay (the label is still read out). */}
            <Animated.View style={[styles.under, labelFade]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Text variant="caption" style={[styles.label, { color: ink }]}>{t[tab.id]}</Text>
              <View style={[styles.dot, { backgroundColor: selected ? colors.accent : "transparent" }]} />
            </Animated.View>
          </PressableScale>
          </Animated.View>
        );
      })}
      </View>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((colors) =>
  StyleSheet.create({
    frame: { position: "absolute", top: 8, height: 64 },
    bar: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "row", paddingTop: 8 },
    // Without glass (older iOS, Android, Reduce Transparency): a raised grey pill with a visible
    // edge. The page and its rows use another surface colour, so the bar does not melt into them.
    surface: { backgroundColor: colors.navSelectedBg, borderWidth: 1, borderColor: colors.borderStrong, boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)" },
    fade: { position: "absolute", left: 0, right: 0, top: -48, bottom: 0 },
    ghost: { position: "absolute", top: 12, width: 60, alignItems: "center", gap: 3 },
    slot: { flex: 1 },
    tab: { flex: 1, minHeight: 44, alignItems: "center", gap: 3 },
    under: { alignItems: "center", gap: 3 },
    label: { fontSize: 12, lineHeight: 15 },
    dot: { width: 4, height: 4, borderRadius: 2 },
  }),
);

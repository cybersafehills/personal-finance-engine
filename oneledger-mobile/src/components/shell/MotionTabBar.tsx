import { GuideAnchor } from "@/features/guides/GuideAnchor";
import { BrandNavIcon } from "@/components/ds/BrandIcon";
import { router, Tabs, usePathname } from "expo-router";
import type { ComponentProps } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { haptic } from "@/motion/haptics";
import { useMotionReduced } from "@/motion/preferences";
import { DOCK_SLOTS, classicCentre, minimalCentre, popIn, slideFrom, surfaceIn, type DockTab } from "./dockMorph";
import { duration } from "@/motion/tokens";
import { TabIndicator } from "./TabIndicator";
import { GlassSurface } from "@/components/ds/GlassSurface";
import { Text } from "@/components/ds/Text";
import { PressableScale } from "@/components/ds/PressableScale";
import { useTheme } from "@/theme/ThemeProvider";
import { DOCK_BODY, dockBottomGap } from "./dockClearance";
import { useNavigationChrome } from "./NavigationChromeContext";
import { useMessages } from "@/i18n/messages";

type TabProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];
/** Narrowest comfortable dock: ~60pt per slot plus a little padding, never wider than the full dock. */
export const tightDockWidth = (full: number, payOn: boolean) => Math.min(full, (payOn ? 5 : 4) * 60 + 20);
const DOCK_RADIUS = 22;
const routes = [
  { name: "index", key: "home", icon: "home", home: 0 },
  { name: "transactions", key: "transactions", icon: "list", home: 1 },
  { name: "plan", key: "plan", icon: "target", home: 3 },
  { name: "more", key: "more", icon: "grid", home: 4 },
] as const;

/**
 * A floating dock: a pill with the page visible around it and no band behind. The pill is Liquid Glass,
 * by the owner's choice, tinted enough that a busy list behind never competes with the labels. Without
 * glass (older iOS, Android, Reduce Transparency) it is the solid pill it always was. See GlassSurface.
 */
export function MotionTabBar({ arriving = false, ...props }: Partial<TabProps> & { arriving?: boolean } = {}) {
  const { colors } = useTheme();
  const reduced = useMotionReduced();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Computed here: a plain function cannot be called from inside an animated style.
  const gap = dockBottomGap(insets.bottom);
  const { compactProgress, keyboardHeight, payOn } = useNavigationChrome();
  const path = usePathname();
  // The navigator (or the path) is the only truth about where the user is.
  const selected = routes.findIndex((item) => props.state
    ? props.state.routes[props.state.index]?.name === item.name
    : path === (item.name === "index" ? "/" : `/${item.name}`));
  const horizontal = Math.max(12, insets.left, insets.right);
  const dockWidth = width - horizontal * 2;
  const tightWidth = tightDockWidth(dockWidth, payOn);
  const frameStyle = useAnimatedStyle(() => ({
    height: keyboardHeight > 0 ? 0 : DOCK_BODY - 8 * (compactProgress?.get() ?? 0) + gap,
    opacity: keyboardHeight > 0 ? 0 : 1,
  }));
  // As the labels fold away the dock hugs its icons: narrower, centred, same pill shape.
  const dockStyle = useAnimatedStyle(() => {
    const c = compactProgress?.get() ?? 0;
    const w = dockWidth + (tightWidth - dockWidth) * c;
    return { height: 64 - 8 * c, width: w, left: horizontal + (dockWidth - w) / 2 };
  });
  return (
    <Animated.View pointerEvents={keyboardHeight > 0 ? "none" : "box-none"} accessibilityLabel={useMessages().insights.shell.mainNavigation} style={frameStyle}>
      <Animated.View entering={arriving ? surfaceIn(reduced) : undefined} style={[styles.dock, dockStyle]}>
        <GlassSurface radius={DOCK_RADIUS} testID="dock-surface" solid={{
          backgroundColor: colors.surface,
          borderColor: colors.borderSubtle,
          borderWidth: StyleSheet.hairlineWidth,
          boxShadow: "0 4px 16px rgba(0, 0, 0, 0.10)",
        }} />
        <TabIndicator selected={selected} home={routes[selected]?.home ?? 0} dockWidth={dockWidth} tightWidth={tightWidth} />
        {routes.map((item, position) => (
          <MotionTab key={item.name} item={item} position={position} dockWidth={dockWidth} tightWidth={tightWidth} arriving={arriving} navigation={props.state ? props as TabProps : undefined} />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

function MotionTab({ item, position, dockWidth, tightWidth, navigation, arriving = false }: {
  item: typeof routes[number]; position: number; dockWidth: number; tightWidth: number; navigation?: TabProps; arriving?: boolean;
}) {
  const screen = useWindowDimensions().width;
  const insets = useSafeAreaInsets();
  const { compactProgress, awayProgress, payOn, compact } = useNavigationChrome();
  const path = usePathname();
  const reduced = useMotionReduced();
  const route = navigation?.state.routes.find(r => r.name === item.name);
  const t = useMessages().insights.shell;
  const itemLabel = t[item.key];
  const focused = navigation ? navigation.state.routes[navigation.state.index]?.name === item.name : path === (item.name === "index" ? "/" : `/${item.name}`);
  const width = dockWidth / (payOn ? 5 : 4);
  const positionStyle = useAnimatedStyle(() => {
    const away = payOn ? (awayProgress?.get() ?? 0) : 0;
    const c = compactProgress?.get() ?? 0;
    const liveWidth = dockWidth + (tightWidth - dockWidth) * c;
    const normalWidth = liveWidth / (payOn ? 5 : 4);
    const detailWidth = liveWidth / 4;
    return {
      width: normalWidth + (detailWidth - normalWidth) * away,
      left: normalWidth * (payOn ? item.home : position) * (1 - away) + detailWidth * position * away,
    };
  });
  const labelStyle = useAnimatedStyle(() => ({
    opacity: 1 - (compactProgress?.get() ?? 0),
    height: 14 * (1 - (compactProgress?.get() ?? 0)),
  }));
  if (navigation && !route) return null;
  // Back from Minimal: each tab slides out from its Minimal spot to its Classic slot; Plan, which
  // Minimal has no room for, grows back in once the others have made space.
  const fromSlot = DOCK_SLOTS[item.name as DockTab]?.minimal;
  const entering = !arriving ? undefined : fromSlot == null ? popIn(160, reduced)
    : slideFrom(minimalCentre(fromSlot, screen, insets) - classicCentre(item.home, screen, insets), position * 30, reduced);
  return (
    <Animated.View testID={`nav-position-${item.name}`} entering={entering} style={[{ position: "absolute", top: 10 }, positionStyle]}>
      <GuideAnchor persistent id={`nav-${item.name}`}>
        <PressableScale
          accessibilityRole="tab"
          accessibilityLabel={itemLabel}
          accessibilityState={{ selected: focused }}
          aria-selected={focused}
          onPress={() => {
            if (!focused) haptic("selection");
            if (navigation && route) {
              const event = navigation.emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigation.navigateToTab(route.key);
            } else {
              router.navigate(item.name === "index" ? "/" : `/${item.name}`);
            }
          }}
          onLongPress={() => { if (navigation && route) navigation.emitter.emit({ type: "tabLongPress", target: route.key }); }}
          style={{ minHeight: 44, alignItems: "center", justifyContent: "center", gap: 4 }}
        >
          <Animated.View style={{
            borderRadius: 12, width: 40, height: 26, alignItems: "center", justifyContent: "center",
                        transform: [{ translateY: focused && !reduced ? -1 : 0 }],
            transitionProperty: "transform", transitionDuration: reduced ? duration.instant : duration.fast,
          }}>
            <BrandNavIcon name={item.icon} selected={focused} />
          </Animated.View>
          <Animated.View style={labelStyle} accessibilityElementsHidden={compact}>
            <Text variant="caption" style={{ fontSize: 11, lineHeight: 14 }} color={focused ? "navSelectedInk" : "textPrimary"}>{item.name === "transactions" && width < 70 ? t.activity : itemLabel}</Text>
          </Animated.View>
        </PressableScale>
      </GuideAnchor>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  dock: { position: "absolute", top: 8 },
});

/** Tabs reserve the same space; the visible dock persists above the signed-in Stack. */
export function NavigationDockSpacer() {
  const insets = useSafeAreaInsets();
  const gap = dockBottomGap(insets.bottom);
  const { compactProgress, keyboardHeight } = useNavigationChrome();
  const style = useAnimatedStyle(() => ({ height: keyboardHeight > 0 ? 0 : DOCK_BODY - 8 * (compactProgress?.get() ?? 0) + gap }));
  return <Animated.View pointerEvents="none" style={style} />;
}

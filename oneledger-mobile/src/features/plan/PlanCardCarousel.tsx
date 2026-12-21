import Feather from "@expo/vector-icons/Feather";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Image, Pressable, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Animated, { Easing, Extrapolation, FadeIn, interpolate, ReduceMotion, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";

import { Text } from "@/components/ds";
import { isBrandMotionEnabled, useFoldEnabled } from "@/components/brand/flags";
import { useMotionReduced } from "@/motion/preferences";
import { curve, duration } from "@/motion/tokens";
import { lookup, useMessages } from "@/i18n";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { fonts } from "@/theme/typography";
import { HAND_LOOP_MS, HandHint } from "@/features/app-experience/HandHint";
import { PLANS, type PlanId } from "./catalog";
import { familyOf } from "./family";
import { PLAN_ROOM } from "./rooms";

// The scenes are 4:3. Each fills a square box; `focus` says which part of the
// extra width to keep (0 = left edge, 0.5 = centre).
export const ART = [
  { source: require("../../../assets/paywall/fold-ledger.jpg"), focus: 0.5 },
  { source: require("../../../assets/paywall/fold-garden.jpg"), focus: 0.5 },
  { source: require("../../../assets/paywall/fold-workspace.jpg"), focus: 0.55 },
];
const ACTIVITIES = ["A little clarity, every day.", "More room for your goals.", "Give your business a clear view."];
const ICONS = ["book-open", "target", "briefcase"] as const;
const artIndex = (id: PlanId) => PLANS.findIndex(p => p.id === id);
const GAP = 16;
/** A box beside the centre one is drawn this much smaller and fainter, and grows in as it slides to the centre. */
const ASIDE_SCALE = 0.8;
const ASIDE_OPACITY = 0.45;

/** One box: its size and fade follow how far it sits from the centre while the row moves. */
function Tile({ position, x, stride, style, children, ...rest }: {
  position: number; x: SharedValue<number>; stride: number; style: object; children: React.ReactNode;
} & React.ComponentProps<typeof View>) {
  const motion = useAnimatedStyle(() => {
    const away = Math.abs(x.get() / stride - position);
    return {
      opacity: interpolate(away, [0, 1], [1, ASIDE_OPACITY], Extrapolation.CLAMP),
      transform: [{ scale: interpolate(away, [0, 1], [1, ASIDE_SCALE], Extrapolation.CLAMP) }],
    };
  });
  return <Animated.View {...rest} style={[style, motion]}>{children}</Animated.View>;
}

/** Left alone on the first plan this long, a hand shows that the row slides. */
export const SWIPE_HINT_MS = 10_000;
/** The hand's turns before it leaves by itself, and how far and how long the row leans to show the next plan. */
const HINT_LOOPS = 4;
const PEEK_SHARE = 0.35;
const PEEK_START_MS = HAND_LOOP_MS * 0.28;
const PEEK_MS = 1000;

/** Swipeable mascot boxes, one per plan of the same family, with the neighbour peeking in. */
export function PlanCardCarousel({ selected, onSelect, width, tileSize, swipeHint = false }: {
  selected: PlanId; onSelect(id: PlanId): void; width: number; tileSize: number;
  /** Show, once, that there is another plan beside the first. */
  swipeHint?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const enabled = useFoldEnabled();
  const reduced = useMotionReduced();
  const dragging = useRef(false);
  const scroll = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const plans = familyOf(selected);
  const shown = PLANS.filter(p => plans.includes(p.id));
  const index = shown.findIndex(p => p.id === selected);
  const stride = tileSize + GAP;
  const { room, ink } = PLAN_ROOM[selected];
  const w = useMessages().paid.carousel;
  const activity = (id: PlanId) => lookup(w, id) ?? ACTIVITIES[artIndex(id)];
  const x = useSharedValue(index * stride);
  const onScroll = useAnimatedScrollHandler(event => { x.set(event.contentOffset.x); });
  useEffect(() => {
    scroll.current?.scrollTo({ x: index * stride, animated: !reduced && isBrandMotionEnabled() });
  }, [index, stride, reduced]);
  // Any touch, or another plan, means the person knows: the hint never comes back.
  const [hint, setHint] = useState<"waiting" | "showing" | "done">("waiting");
  const canHint = swipeHint && !reduced && index === 0 && shown.length > 1;
  const endHint = () => { if (hint !== "done") setHint("done"); };
  if (hint !== "done" && swipeHint && index > 0) setHint("done");
  useEffect(() => {
    if (!canHint || hint === "done") return;
    if (hint === "waiting") {
      const wait = setTimeout(() => setHint("showing"), SWIPE_HINT_MS);
      return () => clearTimeout(wait);
    }
    // The row leans with the hand's first slide, then settles back where it was.
    const lean = setTimeout(() => scroll.current?.scrollTo({ x: stride * PEEK_SHARE, animated: true }), PEEK_START_MS);
    const back = setTimeout(() => scroll.current?.scrollTo({ x: 0, animated: true }), PEEK_START_MS + PEEK_MS);
    const leave = setTimeout(() => setHint("done"), HAND_LOOP_MS * HINT_LOOPS);
    return () => { clearTimeout(lean); clearTimeout(back); clearTimeout(leave); if (!dragging.current) scroll.current?.scrollTo({ x: 0, animated: true }); };
  }, [canHint, hint, stride]);
  function align() {
    x.set(index * stride);
    scroll.current?.scrollTo({ x: index * stride, animated: false });
  }
  function settled(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!dragging.current) return;
    dragging.current = false;
    const next = Math.max(0, Math.min(shown.length - 1, Math.round(event.nativeEvent.contentOffset.x / stride)));
    if (next !== index) onSelect(shown[next].id);
  }
  return <View>
    <Animated.ScrollView testID="paywall-plan-carousel" ref={scroll} horizontal showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16}
      style={{ height: tileSize, flexGrow: 0, flexShrink: 0 }} nestedScrollEnabled directionalLockEnabled
      snapToInterval={stride} decelerationRate="fast" contentOffset={{ x: index * stride, y: 0 }}
      onContentSizeChange={align} onLayout={align}
      onScrollBeginDrag={() => { dragging.current = true; endHint(); }} onTouchStart={endHint} onMomentumScrollEnd={settled}
      onScrollEndDrag={event => { if (Math.abs(event.nativeEvent.velocity?.x ?? 1) < 0.01) settled(event); }}
      contentContainerStyle={[styles.deck, { paddingHorizontal: Math.max(0, (width - tileSize) / 2) }]}>
      {shown.map((plan, i) => { const art = artIndex(plan.id); return <Tile key={plan.id} testID={`paywall-card-${plan.id}`} position={i} x={x} stride={stride}
        style={[styles.tile, { width: tileSize, height: tileSize, borderRadius: tileSize * 0.16 }]}
        accessibilityElementsHidden={i !== index} importantForAccessibility={i !== index ? "no-hide-descendants" : "auto"}>
        {enabled && !failed[art] ? <Pressable accessible={false} onPress={() => onSelect(plan.id)}>
          <Image testID={`paywall-art-${plan.id}`} source={ART[art].source} resizeMode="cover"
            // Both dimensions must be set, or a bundled image keeps its own 1448×1086.
            style={{ width: tileSize * 4 / 3, height: tileSize, marginLeft: -(tileSize / 3) * ART[art].focus }}
            accessible={false} onError={() => setFailed(old => ({ ...old, [art]: true }))} accessibilityIgnoresInvertColors />
        </Pressable>
          : <View style={styles.fallback}><Feather name={ICONS[art]} size={30} color={colors.insightInk}/>
            <Text variant="caption" color="insightInk" style={styles.center}>{activity(plan.id)}</Text>
            {enabled ? <Pressable accessibilityRole="button" accessibilityLabel={w.retry(plan.name)} style={styles.retry} onPress={() => setFailed(old => ({ ...old, [art]: false }))}><Feather name="refresh-cw" size={16} color={colors.textPrimary}/><Text variant="caption">{w.reload}</Text></Pressable> : null}
          </View>}
      </Tile>; })}
    </Animated.ScrollView>
    {canHint && hint === "showing" ? <View testID="paywall-swipe-hint" pointerEvents="none" style={[styles.hint, { top: tileSize * 0.5 }]}><HandHint gesture="swipe" label={w.swipeHint(shown[1].name)} onDark={false} style={styles.hintHand}/></View> : null}
    <View style={styles.name} accessible accessibilityRole="header" accessibilityLabel={`OneLedger ${shown[index].name}`}>
      <Text style={styles.wordmark}>OneLedger</Text>
      <Animated.View key={selected} entering={reduced ? undefined : FadeIn.duration(duration.expressive).easing(Easing.bezier(...curve.enter)).reduceMotion(ReduceMotion.System)} style={[styles.tag, { backgroundColor: colors[ink] }]}><Text variant="label" color={room}>{shown[index].name}</Text></Animated.View>
    </View>
    {shown.length > 1 ? <View style={styles.dots}>{shown.map((plan, i) => <Pressable key={plan.id} accessibilityRole="button" accessibilityLabel={w.show(plan.name)} accessibilityState={{ selected: index === i }} onPress={() => onSelect(plan.id)} style={styles.dotTarget}>
      <View style={[styles.dot, index === i ? styles.dotOn : null]} />
    </Pressable>)}</View> : null}
  </View>;
}
const useStyles = makeStyles(c => StyleSheet.create({
  deck: { gap: GAP, alignItems: "center" },
  tile: { overflow: "hidden", backgroundColor: c.insightBg, borderCurve: "continuous" },
  fallback: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 12 }, center: { textAlign: "center" },
  hint: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 2 }, hintHand: { position: "relative" },
  retry: { minHeight: 44, paddingHorizontal: 12, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.surface },
  name: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 8, paddingHorizontal: 20 },
  wordmark: { fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.8 },
  tag: { borderRadius: 9, paddingHorizontal: 10, paddingVertical: 3 },
  dots: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginVertical: -6 },
  dotTarget: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  dot: { height: 7, width: 7, borderRadius: 4, backgroundColor: c.textPrimary, opacity: 0.22 },
  dotOn: { width: 22, opacity: 1 },
}));

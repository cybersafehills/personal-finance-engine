import Feather from "@expo/vector-icons/Feather";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, Text as RNText, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, { cubicBezier } from "react-native-reanimated";
import Svg, { Path, Rect } from "react-native-svg";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { Hand } from "@/features/app-experience/HandHint";
import { marked } from "@/features/pairing/marked";
import { useMessages, type Messages } from "@/i18n/messages";
import { curve, duration } from "@/motion/tokens";
import { useMotionReduced } from "@/motion/preferences";
import { makeStyles, useTheme } from "@/theme/ThemeProvider";
import { APPLE_SHORTCUTS as c, MIN_TOUCH_TARGET, radii, space } from "@/theme/tokens";

import { CAPTURE_SHORTCUT_NAME } from "./shortcuts";

// Apple's Shortcuts app acted out, so people recognise the real screen and know
// where to tap. Redrawn from iOS 27.2 in English and French, at the same
// positions; Apple's words live in `iphone.apple`. Only what matters is drawn.
// It is a picture: the caption above it is the real text, and nothing in it
// can be tapped.

type Walk = "list" | "editor";
type AppleWords = Messages["connect"]["iphone"]["apple"];
type Scene = { page: "list" | "about" | "editor"; open?: boolean; on?: boolean };
type Step = { scene: Scene; touch?: (w: AppleWords) => { x: number; y: number }; /** How far the tapped spot moves when the screen answers; the finger goes with it. */ shift?: number; look?: { top: number; height: number } };

/** An iPhone's width in points. Every position below is measured on it. */
const WIDTH = 360;
const HEIGHT: Record<Walk, number> = { list: 336, editor: 530 };
const SCALE = 0.72;

const STEPS: Record<Walk, Step[]> = {
  list: [
    { scene: { page: "list" }, touch: () => ({ x: 295, y: 254 }) },
    { scene: { page: "list", on: true } },
  ],
  editor: [
    { scene: { page: "about" }, touch: () => ({ x: 318, y: 76 }) },
    { scene: { page: "editor" }, touch: (w) => ({ x: w.arrowX, y: 370 }) },
    { scene: { page: "editor", open: true }, touch: () => ({ x: 305, y: 496 }), shift: -42 },
    { scene: { page: "editor", open: true, on: true }, look: { top: 476, height: 37 } },
  ],
};

const EASE = cubicBezier(...curve.enter);
const TOUCH_MS = 2_000;
/** The moment the finger is down, when the screen answers. */
const PRESS_MS = 1_000;
/** From the start of a step to the next: time to read one short line and see the result. */
const STEP_MS = 4_600;
const HAND = {
  "0%": { opacity: 0, transform: [{ translateX: 26 }, { translateY: 30 }, { scale: 1.3 }] },
  "30%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1.3 }] },
  "48%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1.08 }] },
  "62%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1.3 }] },
  "80%": { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1.3 }] },
  "100%": { opacity: 0, transform: [{ translateX: 10 }, { translateY: 14 }, { scale: 1.3 }] },
};
const RIPPLE = {
  "0%": { opacity: 0, transform: [{ scale: 0.5 }] },
  "44%": { opacity: 0, transform: [{ scale: 0.5 }] },
  "54%": { opacity: 1, transform: [{ scale: 0.9 }] },
  "100%": { opacity: 0, transform: [{ scale: 1.7 }] },
};

/** Plays one way to the switch, over and over, with pause and step-by-step buttons. */
export function ShortcutsWalkthrough({ walk }: { walk: Walk }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const words = useMessages().connect.iphone;
  const reduced = useMotionReduced();
  const [spoken, setSpoken] = useState(false);
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [index, setIndex] = useState(0);
  const [pressed, setPressed] = useState(false);
  const steps = STEPS[walk];
  const captions = walk === "list" ? words.flipSwitch : words.findSwitch;
  const last = index === steps.length - 1;
  // Never starts by itself with Reduce Motion, or while VoiceOver is reading.
  const playing = wanted ?? (!reduced && !spoken);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (live) setSpoken(on); }, () => {});
    const change = AccessibilityInfo.addEventListener("screenReaderChanged", setSpoken);
    return () => { live = false; change?.remove(); };
  }, []);

  useEffect(() => {
    if (!playing) return;
    const press = setTimeout(() => setPressed(true), PRESS_MS);
    const next = setTimeout(() => { setPressed(false); setIndex((index + 1) % steps.length); }, STEP_MS);
    return () => { clearTimeout(press); clearTimeout(next); };
  }, [playing, index, steps.length]);

  const go = (to: number) => { setWanted(false); setPressed(false); setIndex(to); };
  const toggle = () => { setPressed(false); setWanted(!playing); };

  const step = steps[index];
  // Once pressed, the screen already shows what the next step starts from.
  const scene = pressed && step.touch && !last ? steps[index + 1].scene : step.scene;
  const spot = step.touch?.(words.apple);
  const at = spot && { x: spot.x, y: spot.y + (pressed ? step.shift ?? 0 : 0) };
  return (
    <View style={styles.card}>
      <View style={walk === "editor" ? styles.caption : null} accessibilityLiveRegion={playing ? "none" : "polite"}>
        <Text>{marked(captions[index])}</Text>
      </View>
      <View testID="shortcuts-picture" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.window, { height: HEIGHT[walk] * SCALE }]}>
        <View style={[styles.screen, { height: HEIGHT[walk] }]}>
          <Screen scene={scene} w={words.apple} moving={!reduced} />
          {step.look ? <View style={[styles.look, step.look]} /> : null}
          {at ? <Finger key={`${index}-${playing}`} at={at} moving={playing && !reduced} /> : null}
        </View>
      </View>
      <View style={styles.row}>
        <Text variant="label" color="textMuted" tabular style={styles.grow} accessibilityElementsHidden importantForAccessibility="no">{words.watchStep(index + 1, steps.length)}</Text>
        <Round icon="chevron-left" label={words.watchBack} disabled={index === 0} onPress={() => go(index - 1)} color={colors.textPrimary} />
        <Round icon={playing ? "pause" : "play"} label={playing ? words.watchPause : words.watchPlay} onPress={toggle} color={colors.textPrimary} />
        <Round icon="chevron-right" label={words.watchNext} disabled={last} onPress={() => go(index + 1)} color={colors.textPrimary} />
      </View>
    </View>
  );
}

function Finger({ at, moving }: { at: { x: number; y: number }; moving: boolean }) {
  const run = { animationDuration: TOUCH_MS, animationTimingFunction: EASE, animationFillMode: "both" as const };
  return (
    <>
      <Animated.View style={[art.ring, { left: at.x - 24, top: at.y - 24 }, moving && { animationName: RIPPLE, ...run }]} />
      {/* The drawn fingertip is 13 across and 4 down in the hand. */}
      <Animated.View testID="finger" style={[art.hand, { left: at.x - 13, top: at.y - 4 }, moving && { animationName: HAND, ...run }]}><Hand /></Animated.View>
    </>
  );
}

function Round({ icon, label, disabled = false, onPress, color }: { icon: "chevron-left" | "chevron-right" | "play" | "pause"; label: string; disabled?: boolean; onPress(): void; color: string }) {
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.round, disabled && styles.off]}>
      <Feather name={icon} size={icon.startsWith("chevron") ? 22 : 18} color={color} />
    </PressableScale>
  );
}

// ---- The drawing ---------------------------------------------------------

/** Text at its place on the screen, `y` being its middle. The phone's own font, at Apple's size whatever the text-size setting: it is a picture. */
function T({ x, y, size = 17, bold, color = c.ink, style, children }: { x: number; y: number; size?: number; bold?: boolean; color?: string; style?: StyleProp<TextStyle>; children: ReactNode }) {
  return <RNText allowFontScaling={false} numberOfLines={1} style={[{ position: "absolute", left: x, top: y - size * 0.65, fontSize: size, lineHeight: size * 1.3, fontWeight: bold ? "600" : "400", color }, style]}>{children}</RNText>;
}

function Circle({ x, icon }: { x: number; icon: "chevron-left" | "align-center" | "aperture" }) {
  return <View style={[art.circle, { left: x }]}><Feather name={icon} size={21} color={c.ink} /></View>;
}

function Bubble({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <Svg width={26} height={22} viewBox="0 0 26 22" style={{ position: "absolute", left: x, top: y - 11 }}>
      <Path d="M13 0C5.800 0 0 4.300 0 9.800c0 3.200 2 6 5 7.800-.2 1.500-1 2.800-2.200 3.700 2.300 0 4.300-.8 5.800-2 1.400.3 2.900.5 4.400.5 7.200 0 13-4.400 13-10S20.200 0 13 0Z" fill={color} />
    </Svg>
  );
}

function ShortcutIcon({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <View style={{ position: "absolute", left: x, top: y - size / 2, width: size, height: size, borderRadius: size * 0.24, backgroundColor: c.icon, alignItems: "center", justifyContent: "center" }}>
      <Feather name="layers" size={size * 0.68} color={c.card} />
    </View>
  );
}

/** Slides and changes colour on its own when `on` changes. */
function Switch({ x, y, on, moving }: { x: number; y: number; on: boolean; moving: boolean }) {
  const slide = { transitionDuration: moving ? duration.standard : 0, transitionTimingFunction: EASE };
  return (
    <Animated.View testID={on ? "switch-on" : "switch-off"} style={[art.track, { left: x, top: y - 12.5, backgroundColor: on ? c.green : c.off, transitionProperty: "backgroundColor", ...slide }]}>
      <Animated.View style={[art.thumb, { transform: [{ translateX: on ? 20 : 0 }], transitionProperty: "transform", ...slide }]} />
    </Animated.View>
  );
}

const Line = ({ y, x = 14, w = 332 }: { y: number; x?: number; w?: number }) => <View style={{ position: "absolute", left: x, top: y, width: w, height: 1, backgroundColor: c.line }} />;
const Box = ({ y, h, style }: { y: number; h: number; style?: ViewStyle }) => <View style={[art.box, { top: y, height: h }, style]} />;

function Screen({ scene, w, moving }: { scene: Scene; w: AppleWords; moving: boolean }) {
  if (scene.page === "list") return <List w={w} on={!!scene.on} moving={moving} />;
  if (scene.page === "about") return <About w={w} />;
  return <Editor w={w} open={!!scene.open} on={!!scene.on} moving={moving} />;
}

function List({ w, on, moving }: { w: AppleWords; on: boolean; moving: boolean }) {
  return (
    <>
      <Circle x={14} icon="chevron-left" />
      <Circle x={306} icon="align-center" />
      <T x={15} y={126} size={30} bold>{w.automation}</T>
      <T x={33} y={170} bold>{w.personal}</T>
      <Box y={190} h={127} />
      <Bubble x={39} y={224} color={c.green} />
      <Feather name="arrow-right" size={21} color={c.grey} style={{ position: "absolute", left: 74, top: 213 }} />
      <ShortcutIcon x={106} y={224} size={26} />
      <T x={40} y={255} size={15} bold>{w.whenGet[0]}</T>
      <T x={40} y={275} size={15} bold>{w.whenGet[1]}</T>
      <T x={40} y={294} size={12} color={c.grey}>{CAPTURE_SHORTCUT_NAME}</T>
      <Switch x={266} y={254} on={on} moving={moving} />
    </>
  );
}

/** The page iOS 27 may show first. Apple writes its own summary there, so it is left as blank lines. */
function About({ w }: { w: AppleWords }) {
  return (
    <>
      <Circle x={14} icon="chevron-left" />
      <T x={70} y={76} size={15} bold style={{ right: 100, textAlign: "center" }}>{CAPTURE_SHORTCUT_NAME}</T>
      <View style={[art.edit, { minWidth: 57 }]}><RNText allowFontScaling={false} style={art.editText}>{w.edit}</RNText></View>
      <Box y={132} h={216} style={{ left: 28, right: 28, borderRadius: 54 }} />
      {[214, 238, 262].map((y, i) => <View key={y} style={[art.blank, { top: y, left: 74 + i * 12, right: 74 + i * 12 }]} />)}
    </>
  );
}

function Editor({ w, open, on, moving }: { w: AppleWords; open: boolean; on: boolean; moving: boolean }) {
  // Off: a dashed grey box with a banner, which pushes its rows down by 42.
  const d = on ? -42 : 0;
  const bottom = (on ? 515 : open ? 517 : 477);
  return (
    <>
      <Circle x={14} icon="chevron-left" />
      <ShortcutIcon x={84} y={76} size={22} />
      <T x={111} y={76} size={15} bold>{CAPTURE_SHORTCUT_NAME}</T>
      <Circle x={306} icon="aperture" />
      <Box y={118} h={138} />
      <Feather name="download" size={16} color={c.blue} style={{ position: "absolute", left: 31, top: 135 }} />
      {w.receive.map((part) => part.pill
        ? <Pill key={part.text} x={part.x} y={part.y} faint={part.faint}>{part.text}</Pill>
        : <T key={part.text} x={part.x} y={part.y}>{part.text}</T>)}
      <T x={31} y={207} size={15} bold color={c.grey}>{w.noInput}</T>
      <Pill x={28} y={234}>{w.carryOn}</Pill>

      {on ? <Box y={274} h={bottom - 274} /> : (
        <>
          <Svg width={WIDTH} height={HEIGHT.editor} style={{ position: "absolute" }}>
            <Rect x={15} y={275} width={330} height={bottom - 275} rx={26} fill="none" stroke={c.dash} strokeWidth={1.6} strokeDasharray="8 5" />
          </Svg>
          <View style={art.banner} />
          <Feather name="clock" size={16} color={c.ink} style={{ position: "absolute", left: 34, top: 291 }} />
          <T x={56} y={300} size={12}>{w.turnedOff}</T>
        </>
      )}
      <Bubble x={27} y={341 + d} color={on ? c.green : c.bubbleOff} />
      <T x={59} y={341 + d}>{w.whenReceive[0]}</T>
      <T x={29} y={370 + d}>{w.whenReceive[1]}</T>
      <View style={[art.arrow, { left: w.arrowX - 10, top: 360 + d }]}><Feather name={open ? "chevron-down" : "chevron-right"} size={14} color={c.blue} /></View>
      <Line y={394 + d} />
      <Pill x={26} y={416 + d}>{w.message}</Pill>
      <T x={117} y={416 + d}>{w.contains}</T>
      <Pill x={w.rwfX} y={416 + d}>RWF</Pill>
      <Line y={436 + d} />
      <Feather name="plus-circle" size={17} color={c.blue} style={{ position: "absolute", left: 29, top: 448 + d }} />
      <T x={54} y={456 + d} size={15} color={c.blue}>{w.addFilter}</T>
      {open ? (
        <>
          <Line y={476 + d} />
          <T x={29} y={496 + d} size={15}>{w.automation}</T>
          <Switch x={277} y={496 + d} on={on} moving={moving} />
        </>
      ) : null}
      {on ? (
        <>
          <Line y={474} />
          <T x={29} y={494} size={15}>{w.confirm}</T>
          <Switch x={277} y={494} on={false} moving={false} />
        </>
      ) : null}
    </>
  );
}

function Pill({ x, y, faint, children }: { x: number; y: number; faint?: boolean; children: string }) {
  return (
    <View style={[art.pill, { left: x, top: y - 12 }]}>
      <RNText allowFontScaling={false} style={{ fontSize: 17, lineHeight: 22, color: c.blue, opacity: faint ? 0.45 : 1 }}>{children}</RNText>
    </View>
  );
}

const art = StyleSheet.create({
  box: { position: "absolute", left: 14, right: 14, borderRadius: 26, borderCurve: "continuous", backgroundColor: c.card },
  circle: { position: "absolute", top: 56, width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.button, alignItems: "center", justifyContent: "center" },
  edit: { position: "absolute", top: 56, right: 14, height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.button, alignItems: "center", justifyContent: "center" },
  editText: { fontSize: 15, color: c.ink },
  blank: { position: "absolute", height: 10, borderRadius: 5, backgroundColor: c.banner },
  banner: { position: "absolute", left: 23, right: 23, top: 283, height: 33, borderRadius: 17, backgroundColor: c.banner },
  arrow: { position: "absolute", width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: c.blue, alignItems: "center", justifyContent: "center" },
  pill: { position: "absolute", height: 24, paddingHorizontal: 6, borderRadius: 8, backgroundColor: c.pill, justifyContent: "center" },
  track: { position: "absolute", width: 57, height: 25, borderRadius: 13, padding: 1.5 },
  thumb: { width: 34, height: 22, borderRadius: 11, backgroundColor: c.card },
  hand: { position: "absolute", width: 33, height: 33, transformOrigin: "13px 4px", transform: [{ scale: 1.3 }] },
  ring: { position: "absolute", width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderColor: c.frame, backgroundColor: c.press },
});

const useStyles = makeStyles((colors) => StyleSheet.create({
  card: { gap: space[2] },
  /** The top of an iPhone: rounded above, cut off below. */
  window: { width: WIDTH * SCALE + 10, alignSelf: "center", overflow: "hidden", borderTopLeftRadius: 38, borderTopRightRadius: 38, borderWidth: 5, borderBottomWidth: 0, borderColor: c.frame, backgroundColor: c.page },
  screen: { width: WIDTH, transform: [{ scale: SCALE }], transformOrigin: "top left" },
  look: { position: "absolute", left: 18, right: 18, borderRadius: 12, borderWidth: 3, borderColor: colors.accentSolid },
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  grow: { flex: 1 },
  /** Two lines, so the page stays put from step to step. */
  caption: { minHeight: 48, justifyContent: "flex-end" },
  round: { width: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  off: { opacity: 0.35 },
}));

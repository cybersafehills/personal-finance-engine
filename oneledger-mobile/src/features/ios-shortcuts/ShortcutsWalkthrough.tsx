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
// where to tap. Redrawn from iOS 27.2 ("add", "addPlain", "list", "check", "editor") and iOS 26.5
// ("add26", and "make", an automation made by hand), and iOS 18.6 ("add18", "make18"), in English and French, at the same positions; Apple's words live in `iphone.apple`. Only what matters is drawn.
// It is a picture: the caption above it is the real text, and nothing in it
// can be tapped.

type Walk = "add" | "addPlain" | "add26" | "add18" | "make18" | "list" | "check" | "editor" | "make";
type AppleWords = Messages["connect"]["iphone"]["apple"];
type Scene =
  | { page: "list" | "about" | "editor"; open?: boolean; on?: boolean }
  | { page: "found"; asks?: boolean; locked?: boolean } | { page: "library"; ios26?: boolean } | { page: "setUp"; on?: boolean }
  | { page: "none" } | { page: "kinds" } | { page: "pick" } | { page: "made" }
  | { page: "found18" | "library18" | "none18" | "kinds18" | "pick18" | "made18" } | { page: "when18"; asking?: boolean; rwf?: boolean; now?: boolean }
  | { page: "when"; asking?: boolean; rwf?: boolean; now?: boolean };
type Step = { scene: Scene; touch?: (w: AppleWords) => { x: number; y: number }; /** How far the tapped spot moves when the screen answers; the finger goes with it. */ shift?: number; look?: { top: number; height: number; left?: number; right?: number } };

/** An iPhone's width in points. Every position below is measured on it. */
const WIDTH = 360;
const HEIGHT: Record<Walk, number> = { add: 490, addPlain: 490, add26: 490, add18: 490, make18: 570, list: 336, check: 336, editor: 530, make: 530 };
const SCALE = 0.72;

/** Message is below the fold of the picture, so that page is drawn scrolled by this much. */
const KINDS_UP = 150;
const KINDS18_UP = 170;
/** The question box is centred, so a longer question starts higher. */
const askTop = (w: AppleWords) => 164 - 9 * (w.make.ask.length - 2);

/** Walks where a tap changes the whole page: read first, then the tap, then words and page change together. */
const PAGED: Walk[] = ["add", "addPlain", "add26", "add18", "make", "make18"];
/** Around the new shortcut in the list. */
const ADDED = { top: 195, height: 114, left: 7, right: 188 };

const STEPS: Record<Walk, Step[]> = {
  add: [
    { scene: { page: "found", asks: true, locked: true }, touch: () => ({ x: 180, y: 451 }) },
    { scene: { page: "setUp" }, touch: () => ({ x: 312, y: 253 }) },
    { scene: { page: "setUp", on: true }, touch: () => ({ x: 180, y: 398 }) },
    { scene: { page: "library" }, look: ADDED },
  ],
  addPlain: [
    { scene: { page: "found", locked: true }, touch: () => ({ x: 180, y: 451 }) },
    { scene: { page: "library" }, look: ADDED },
  ],
  add26: [
    { scene: { page: "found" }, touch: () => ({ x: 180, y: 451 }) },
    { scene: { page: "library", ios26: true }, look: ADDED },
  ],
  add18: [
    { scene: { page: "found18" }, touch: () => ({ x: 180, y: 451 }) },
    { scene: { page: "library18" }, look: { top: 176, height: 123, left: 7, right: 178 } },
  ],
  make18: [
    { scene: { page: "none18" }, touch: () => ({ x: 180, y: 487 }) },
    { scene: { page: "kinds18" }, touch: () => ({ x: 180, y: 648 - KINDS18_UP }) },
    { scene: { page: "when18" }, touch: () => ({ x: 300, y: 256 }) },
    { scene: { page: "when18", asking: true, rwf: true }, touch: (w) => ({ x: 241, y: 331 + 7 * (w.make.ask.length - 2) }) },
    { scene: { page: "when18", rwf: true }, touch: () => ({ x: 200, y: 366 }) },
    { scene: { page: "when18", rwf: true, now: true }, touch: () => ({ x: 328, y: 90 }) },
    { scene: { page: "pick18" }, touch: () => ({ x: 249, y: 505 }) },
    { scene: { page: "made18" }, look: { top: 174, height: 137, left: 8, right: 8 } },
  ],
  check: [
    { scene: { page: "list", on: true }, look: { top: 200, height: 107 } },
    { scene: { page: "list" }, touch: () => ({ x: 295, y: 254 }) },
    { scene: { page: "list", on: true } },
  ],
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
  make: [
    { scene: { page: "none" }, touch: () => ({ x: 180, y: 495 }) },
    { scene: { page: "kinds" }, touch: () => ({ x: 180, y: 604 - KINDS_UP }) },
    { scene: { page: "when" }, touch: () => ({ x: 304, y: 270 }) },
    { scene: { page: "when", asking: true, rwf: true }, touch: (w) => ({ x: 246, y: askTop(w) + 176 + 18 * (w.make.ask.length - 2) }) },
    { scene: { page: "when", rwf: true }, touch: () => ({ x: 220, y: 395 }) },
    { scene: { page: "when", rwf: true, now: true }, touch: () => ({ x: 308, y: 90 }) },
    { scene: { page: "pick" }, touch: () => ({ x: 249, y: 449 }) },
    { scene: { page: "made" }, look: { top: 190, height: 135 } },
  ],
};

const EASE = cubicBezier(...curve.enter);
const TOUCH_MS = 2_000;
/** The moment the finger is down, when the screen answers. */
const PRESS_MS = 1_000;
/** From the start of a step to the next: time to read one short line and see the result. */
const STEP_MS = 4_600;
/** The same, for `PAGED` walks. */
const PAGE_WAIT_MS = 1_700;
const PAGE_STEP_MS = 3_800;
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
  const captions = { add: words.addAndTurnOn, addPlain: words.addOnly, add26: words.addOnly, add18: words.addOnly, make18: words.makeAutomation, list: words.flipSwitch, check: words.checkSwitch, editor: words.findSwitch, make: words.makeAutomation }[walk];
  const last = index === steps.length - 1;
  const paged = PAGED.includes(walk);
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
    const press = paged ? undefined : setTimeout(() => setPressed(true), PRESS_MS);
    const next = setTimeout(() => { setPressed(false); setIndex((index + 1) % steps.length); }, paged && index < steps.length - 1 ? PAGE_STEP_MS : STEP_MS);
    return () => { clearTimeout(press); clearTimeout(next); };
  }, [playing, index, steps.length, paged]);

  const go = (to: number) => { setWanted(false); setPressed(false); setIndex(to);
    AccessibilityInfo.announceForAccessibility(captions[to].replaceAll("**", ""));
  };
  const toggle = () => { setPressed(false); setWanted(!playing); };

  const step = steps[index];
  // Once pressed, the screen already shows what the next step starts from.
  const scene = pressed && step.touch && !last ? steps[index + 1].scene : step.scene;
  const spot = step.touch?.(words.apple);
  const at = spot && { x: spot.x, y: spot.y + (pressed ? step.shift ?? 0 : 0) };
  return (
    <View style={styles.card}>
      <View style={walk === "list" ? null : styles.caption}>
        <Text>{marked(captions[index])}</Text>
      </View>
      <View testID="shortcuts-picture" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.window, { height: HEIGHT[walk] * SCALE }]}>
        <View style={[styles.screen, { height: HEIGHT[walk] }]}>
          <Screen scene={scene} w={words.apple} moving={!reduced} />
          {step.look ? <View style={[styles.look, step.look]} /> : null}
          {at ? <Finger key={`${index}-${playing}`} at={at} moving={playing && !reduced} wait={paged ? PAGE_WAIT_MS : 0} /> : null}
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

function Finger({ at, moving, wait }: { at: { x: number; y: number }; moving: boolean; wait: number }) {
  const run = { animationDuration: TOUCH_MS, animationDelay: wait, animationTimingFunction: EASE, animationFillMode: "both" as const };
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

function Circle({ x, y = 56, icon }: { x: number; y?: number; icon: "chevron-left" | "align-center" | "aperture" | "plus" | "x" | "share" }) {
  return <View style={[art.circle, { left: x, top: y }]}><Feather name={icon} size={21} color={c.ink} /></View>;
}

function Bubble({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <Svg width={26} height={22} viewBox="0 0 26 22" style={{ position: "absolute", left: x, top: y - 11 }}>
      <Path d="M13 0C5.800 0 0 4.300 0 9.800c0 3.200 2 6 5 7.800-.2 1.500-1 2.800-2.200 3.700 2.300 0 4.300-.8 5.800-2 1.400.3 2.900.5 4.400.5 7.200 0 13-4.400 13-10S20.200 0 13 0Z" fill={color} />
    </Svg>
  );
}

function ShortcutIcon({ x, y, size, outline }: { x: number; y: number; size: number; outline?: boolean }) {
  return (
    <View style={{ position: "absolute", left: x, top: y - size / 2, width: size, height: size, borderRadius: size * 0.24, backgroundColor: c.icon, alignItems: "center", justifyContent: "center" }}>
      <ShortcutsMark size={size * 0.74} color={c.card} outline={outline} />
    </View>
  );
}

/** The two stacked tiles Apple draws on every shortcut. */
export function ShortcutsMark({ size, color, outline, style }: { size: number; color: string; outline?: boolean; style?: ViewStyle }) {
  const paint = outline ? { fill: "none", stroke: color, strokeWidth: 1.8 } : { fill: color };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <Path d="M10.500 1.600a3.200 3.200 0 0 1 3 0l7.300 3.900c1.700.9 1.700 3.300 0 4.200l-7.300 3.900a3.200 3.200 0 0 1-3 0L3.200 9.700c-1.700-.9-1.700-3.300 0-4.200Z" {...paint} />
      <Path d="M2.500 12.900 10 16.900a4.200 4.200 0 0 0 4 0l7.500-4c1 1.400.7 3.400-.9 4.300l-7.100 3.800a3.200 3.200 0 0 1-3 0l-7.100-3.800c-1.600-.9-1.900-2.900-.9-4.300Z" {...paint} />
    </Svg>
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
  if (scene.page === "found") return <Found w={w} {...scene} />;
  if (scene.page === "library") return <Library w={w} ios26={scene.ios26} />;
  if (scene.page === "setUp") return <SetUp w={w} on={!!scene.on} moving={moving} />;
  if (scene.page === "none") return <None w={w} />;
  if (scene.page === "kinds") return <Kinds w={w} />;
  if (scene.page === "when") return <When w={w} {...scene} />;
  if (scene.page === "pick") return <Pick w={w} />;
  if (scene.page === "found18") return <Found18 w={w} />;
  if (scene.page === "library18") return <Library18 w={w} />;
  if (scene.page === "none18") return <None18 w={w} />;
  if (scene.page === "kinds18") return <Kinds18 w={w} />;
  if (scene.page === "when18") return <When18 w={w} {...scene} />;
  if (scene.page === "pick18") return <Pick18 w={w} />;
  if (scene.page === "made18") return <Made18 w={w} />;
  if (scene.page === "made") return <Made w={w} />;
  return scene.page === "editor" ? <Editor w={w} open={!!scene.open} on={!!scene.on} moving={moving} /> : null;
}

// Adding it, as the iCloud link shows it (a file opened by hand looks different).
// On a phone the buttons sit lower: the empty space above them is cut short.
// 3.3.0's own link is not published: its first page is the 3.2.2 one, with the
// button Apple showed for the 3.3.0 file.

function Found({ w, asks, locked }: { w: AppleWords; asks?: boolean; locked?: boolean }) {
  const watch = locked ? 357 : 393;
  return (
    <>
      <Sheet color={c.card} />
      <Circle x={14} y={70} icon="x" />
      <Circle x={306} y={70} icon="share" />
      <Middle y={134} size={24} bold>{CAPTURE_SHORTCUT_NAME}</Middle>
      {/* The date it was shared, which changes with every release. */}
      <View style={[art.blank, { top: 166, left: 105, right: 105 }]} />
      <Tile x={104} y={201} color={c.addTile} ink={c.card} icon="shortcut" badge="more-horizontal" lines={["OneLedger", "Capture"]} />
      <T x={22} y={watch - 35} size={15} bold color={c.grey}>{w.add.about}</T>
      <View style={[art.fact, { top: watch - 12.5, backgroundColor: c.ink }]}><Feather name="watch" size={16} color={c.card} /></View>
      <T x={58} y={watch} size={15}>{w.add.watch}</T>
      {locked ? (
        <>
          <View style={[art.fact, { top: 380.5, backgroundColor: c.blue }]}><Feather name="lock" size={14} color={c.card} /></View>
          <T x={58} y={393} size={15}>{w.add.locked}</T>
        </>
      ) : null}
      <Wide y={451} plus={!asks}>{asks ? w.add.setUp : w.add.add}</Wide>
    </>
  );
}

/** Where Shortcuts lands once it is added. */
function Library({ w, ios26 }: { w: AppleWords; ios26?: boolean }) {
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.card }]} />
      <Circle x={14} icon="chevron-left" />
      <View style={[art.edit, ios26 && { right: 64 }]}><RNText allowFontScaling={false} style={art.editText}>{ios26 ? w.edit : w.add.select}</RNText></View>
      {ios26 ? <Circle x={306} icon="plus" /> : null}
      <T x={15} y={126} size={30} bold>{w.add.all}</T>
      <View style={[art.field, { left: 14, right: 14, top: 151, height: 39, backgroundColor: c.panel }]} />
      <Feather name="search" size={17} color={c.ink} style={{ position: "absolute", left: 26, top: 162 }} />
      <T x={50} y={170} size={16} color={c.grey}>{w.add.search}</T>
      <Tile x={14} y={202} color={c.addTile} ink={c.card} icon="shortcut" badge={ios26 ? "more-horizontal" : "play"} lines={["OneLedger", "Capture"]} />
    </>
  );
}

/** The sentence above the switch is ours, inside the shortcut, and only in English. */
function SetUp({ w, on, moving }: { w: AppleWords; on: boolean; moving: boolean }) {
  return (
    <>
      <Sheet />
      <View style={[art.behind, { top: 64, backgroundColor: c.card, borderTopLeftRadius: 36, borderTopRightRadius: 36 }]} />
      <Middle y={143} size={24} bold>{w.add.title}</Middle>
      <T x={20} y={190} size={15}>Turn on this switch to record your transactions</T>
      <T x={20} y={209} size={15}>automatically</T>
      <Line y={233} x={0} w={WIDTH} />
      <T x={22} y={253} size={15}>{w.automation}</T>
      <Switch x={284} y={253} on={on} moving={moving} />
      <Line y={272} x={0} w={WIDTH} />
      <Wide y={398} plus>{w.add.add}</Wide>
      <Middle y={451} size={15} color={c.blue}>{w.add.skip}</Middle>
    </>
  );
}

const Wide = ({ y, plus, children }: { y: number; plus?: boolean; children: string }) => <View style={[art.wide, { top: y - 22.5 }]}>{plus ? <View style={art.plus}><Feather name="plus" size={12} color={c.blue} /></View> : null}<RNText allowFontScaling={false} style={art.createText}>{children}</RNText></View>;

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

// iOS 26: the automation is made by hand.

/** Text ending at the right edge of a row, so any language lines up. */
const Value = ({ y, children }: { y: number; children: string }) => <T x={0} y={y} size={15} color={c.blue} style={{ right: 33, textAlign: "right" }}>{children}</T>;
const Middle = ({ y, size, bold, color, children }: { y: number; size: number; bold?: boolean; color?: string; children: string }) => <T x={0} y={y} size={size} bold={bold} color={color} style={{ right: 0, textAlign: "center" }}>{children}</T>;
const Chevron = ({ y }: { y: number }) => <Feather name="chevron-right" size={18} color={c.chevron} style={{ position: "absolute", left: 312, top: y - 9 }} />;

/** Nothing made yet: there is no + here, only the blue button. */
function None({ w }: { w: AppleWords }) {
  return (
    <>
      <T x={15} y={126} size={30} bold>{w.automation}</T>
      <Svg width={42} height={50} viewBox="0 0 42 50" style={{ position: "absolute", left: 159, top: 346 }}>
        <Path d="M25 15c1 10 5 16 16 18-11 2-15 7-16 17-1-10-5-15-16-17 11-2 15-8 16-18Z" fill={c.grey} />
        <Path d="M9 9c.6 5 3 8 8 9-5 1-7.400 4-8 9-.6-5-3-8-8-9 5-1 7.400-4 8-9Z" fill={c.off} />
        <Path d="M20 0c.4 3 2 5 5 5.500-3 .5-4.600 2.500-5 5.500-.4-3-2-5-5-5.500 3-.5 4.600-2.500 5-5.500Z" fill={c.line} />
      </Svg>
      <Middle y={424} size={19} bold>{w.make.none}</Middle>
      <Middle y={446} size={13} color={c.grey}>{w.make.noneDetail}</Middle>
      <View style={art.create}><RNText allowFontScaling={false} style={art.createText}>{w.make.create}</RNText></View>
    </>
  );
}

const KIND_ICONS = [{ icon: "clock", color: c.orange }, { icon: "bell", color: c.orange }, { icon: "moon", color: c.sleep }, { icon: "log-in", color: c.blue }, { icon: "log-out", color: c.blue }, { icon: "mail", color: c.mail }, null, { icon: "send", color: c.orange }] as const;
const KIND_Y = [209, 264, 320, 407, 462, 548, 604, 691];

function Kinds({ w }: { w: AppleWords }) {
  return (
    <View style={{ position: "absolute", left: 0, right: 0, top: -KINDS_UP }}>
      <Box y={182} h={165} style={art.group} />
      <Box y={379} h={110} style={art.group} />
      <Box y={521} h={110} style={art.group} />
      <Box y={663} h={110} style={art.group} />
      {w.make.kinds.map(([name, example], i) => {
        const y = KIND_Y[i];
        const kind = KIND_ICONS[i];
        return (
          <View key={name}>
            {kind ? <Feather name={kind.icon} size={22} color={kind.color} style={{ position: "absolute", left: 32, top: y - 11 }} /> : <Bubble x={31} y={y} color={c.green} />}
            <T x={69} y={y - 9} size={15}>{name}</T>
            <T x={69} y={y + 10} size={11} color={c.grey}>{example}</T>
            <Chevron y={y} />
          </View>
        );
      })}
      {[236, 292, 433, 575].map((y) => <Line key={y} y={y} x={69} w={273} />)}
    </View>
  );
}

function When({ w, asking, rwf, now }: { w: AppleWords; asking?: boolean; rwf?: boolean; now?: boolean }) {
  const top = askTop(w);
  const more = 18 * (w.make.ask.length - 2);
  return (
    <>
      <Sheet />
      <Circle x={14} y={70} icon="chevron-left" />
      <View style={[art.next, rwf && !asking && { backgroundColor: c.blue }]}><RNText allowFontScaling={false} style={art.nextText}>{w.make.next}</RNText></View>
      <T x={18} y={146} size={19} bold>{w.make.when}</T>
      <Box y={169} h={46} style={art.group} />
      <T x={33} y={192} size={15}>{w.make.sender}</T>
      <Value y={192}>{w.make.anySender}</Value>
      <Box y={247} h={46} style={art.group} />
      <T x={33} y={270} size={15}>{w.make.contains}</T>
      <Value y={270}>{rwf && !asking ? "RWF" : w.make.choose}</Value>
      <Box y={325} h={93} style={art.group} />
      <T x={33} y={348} size={15}>{w.make.confirm}</T>
      <Line y={371} x={33} w={295} />
      <T x={33} y={395} size={15}>{w.make.now}</T>
      <View testID={now ? "run-now" : "run-confirm"} style={{ position: "absolute", left: 304, top: (now ? 395 : 348) - 10 }}><Feather name="check" size={20} color={c.blue} /></View>
      {asking ? (
        <>
          <View style={art.shade} />
          <View style={[art.ask, { top, height: 211 + more }]} />
          <T x={64} y={top + 29} size={15} bold>{w.make.contains}</T>
          {w.make.ask.map((line, i) => <T key={line} x={64} y={top + 53 + 18 * i} size={13} color={c.grey}>{line}</T>)}
          <View style={[art.field, { left: 50, right: 50, top: top + 94 + more }]} />
          <T x={64} y={top + 115 + more} size={15}>RWF</T>
          <View style={[art.field, { left: 51, width: 126, top: top + 154 + more }]} />
          <View style={[art.field, { left: 184, width: 126, top: top + 154 + more }]} />
          <T x={51} y={top + 176 + more} size={15} style={{ width: 126, textAlign: "center" }}>{w.make.cancel}</T>
          <T x={184} y={top + 176 + more} size={15} bold style={{ width: 126, textAlign: "center" }}>{w.make.done}</T>
          <View style={art.keyboard} />
        </>
      ) : null}
    </>
  );
}

function Pick({ w }: { w: AppleWords }) {
  return (
    <>
      <Sheet />
      <Circle x={14} y={70} icon="chevron-left" />
      <T x={15} y={140} size={29} bold>{w.make.title[0]}</T>
      <T x={15} y={177} size={29} bold>{w.make.title[1]}</T>
      <T x={48} y={218} size={17}>{w.make.start}</T>
      <Tile x={14} y={240} color={c.dash} ink={c.grey} icon="plus" lines={w.make.blank} />
      <ShortcutIcon x={19} y={378} size={21} />
      <T x={48} y={378} size={17}>{w.make.mine}</T>
      <Tile x={14} y={399} color={c.folder} ink={c.card} icon="folder" lines={w.make.folder} />
      <Tile x={174} y={399} color={c.tile} ink={c.card} icon="shortcut" lines={["OneLedger", "Capture"]} />
    </>
  );
}

function Tile({ x, y, color, ink, icon, badge, ios18, lines }: { x: number; y: number; color: string; ink: string; icon: "plus" | "folder" | "shortcut"; badge?: "more-horizontal" | "play"; ios18?: boolean; lines: string[] }) {
  return (
    <View style={[art.tile, { left: x, top: y, backgroundColor: color }, ios18 && art.tile18]}>
      {icon === "shortcut" ? <ShortcutsMark size={26} color={ink} outline={ios18} style={art.tileIcon} /> : <Feather name={icon} size={26} color={ink} style={art.tileIcon} />}
      {badge ? <View style={art.badge}><Feather name={badge} size={badge === "play" ? 13 : 18} color={ink} /></View> : null}
      {lines.map((line, i) => <T key={i} x={ios18 ? 11 : 15} y={(ios18 ? 88 : 78) - 19 * (lines.length - 1 - i)} size={15} color={ink}>{line}</T>)}
    </View>
  );
}

/** Made and on. iOS 26 shows an arrow here, not a switch. */
function Made({ w }: { w: AppleWords }) {
  return (
    <>
      <Circle x={306} icon="plus" />
      <T x={15} y={126} size={30} bold>{w.automation}</T>
      <T x={15} y={174} size={19} bold>{w.personal}</T>
      <Box y={194} h={127} />
      <Bubble x={31} y={224} color={c.green} />
      <Feather name="arrow-right" size={19} color={c.chevron} style={{ position: "absolute", left: 65, top: 215 }} />
      <ShortcutIcon x={96} y={224} size={26} />
      <T x={31} y={262} size={15} bold>{w.make.row[0]}</T>
      <T x={31} y={281} size={15} bold>{w.make.row[1]}</T>
      <T x={31} y={301} size={12} color={c.grey}>{CAPTURE_SHORTCUT_NAME}</T>
      <Chevron y={258} />
    </>
  );
}

// iOS 18: blue words instead of round buttons, and squarer corners.

const Bar18 = ({ back, next, off, y = 89 }: { back?: string; next?: string; off?: boolean; y?: number }) => (
  <>
    {back === undefined ? null : <Feather name="chevron-left" size={27} color={c.blue} style={{ position: "absolute", left: 2, top: y - 14 }} />}
    {back ? <T x={27} y={y} size={15} color={c.blue}>{back}</T> : null}
    {next ? <T x={0} y={y} size={15} bold color={off ? c.off : c.blue} style={{ right: 14, textAlign: "right" }}>{next}</T> : null}
  </>
);
const Sheet18 = ({ color = c.page }: { color?: string }) => <><View style={[StyleSheet.absoluteFill, { backgroundColor: c.ink }]} /><View style={art.behind18} /><View style={[art.sheet18, { backgroundColor: color }]} /></>;
const Add18 = () => <Feather name="plus" size={24} color={c.blue} style={{ position: "absolute", left: 321, top: 58 }} />;

function Found18({ w }: { w: AppleWords }) {
  return (
    <>
      <Sheet18 color={c.card} />
      <T x={14} y={89} size={15} color={c.blue}>{w.make.cancel}</T>
      <Feather name="share" size={21} color={c.blue} style={{ position: "absolute", left: 320, top: 79 }} />
      <Middle y={130} size={24} bold>{CAPTURE_SHORTCUT_NAME}</Middle>
      <View style={[art.blank, { top: 162, left: 105, right: 105 }]} />
      <Tile x={104} y={197} color={c.addTile18} ink={c.card} icon="shortcut" badge="more-horizontal" ios18 lines={["OneLedger", "Capture"]} />
      <T x={22} y={358} size={15} bold color={c.grey}>{w.add.about}</T>
      <View style={[art.fact, { top: 380.5, backgroundColor: c.ink }]}><Feather name="watch" size={16} color={c.card} /></View>
      <T x={58} y={393} size={15}>{w.add.watch}</T>
      <View style={[art.wide, { top: 428.5, borderRadius: 7 }]}><View style={art.plus}><Feather name="plus" size={12} color={c.blue} /></View><RNText allowFontScaling={false} style={art.createText}>{w.add.add}</RNText></View>
    </>
  );
}

function Library18({ w }: { w: AppleWords }) {
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.card }]} />
      <Bar18 y={70} back={w.ios18.library} />
      <T x={0} y={70} size={15} color={c.blue} style={{ right: 49, textAlign: "right" }}>{w.add.select}</T>
      <Add18 />
      <T x={14} y={111} size={29} bold>{w.add.all}</T>
      <View style={[art.field, { left: 14, right: 14, top: 137, height: 32, borderRadius: 9, backgroundColor: c.panel }]} />
      <Feather name="search" size={16} color={c.grey} style={{ position: "absolute", left: 21, top: 145 }} />
      <T x={42} y={153} size={15} color={c.grey}>{w.add.search}</T>
      <Tile x={14} y={183} color={c.addTile18} ink={c.card} icon="shortcut" badge="more-horizontal" ios18 lines={["OneLedger", "Capture"]} />
    </>
  );
}

function None18({ w }: { w: AppleWords }) {
  return (
    <>
      <T x={14} y={111} size={29} bold>{w.automation}</T>
      <Svg width={42} height={50} viewBox="0 0 42 50" style={{ position: "absolute", left: 159, top: 338 }}>
        <Path d="M25 15c1 10 5 16 16 18-11 2-15 7-16 17-1-10-5-15-16-17 11-2 15-8 16-18Z" fill={c.blue} />
        <Path d="M9 9c.6 5 3 8 8 9-5 1-7.400 4-8 9-.6-5-3-8-8-9 5-1 7.400-4 8-9ZM20 0c.4 3 2 5 5 5.500-3 .5-4.600 2.500-5 5.500-.4-3-2-5-5-5.500 3-.5 4.600-2.500 5-5.500Z" fill={c.blue} opacity={0.45} />
      </Svg>
      <Middle y={416} size={18} bold>{w.make.none}</Middle>
      <Middle y={439} size={13} color={c.grey}>{w.ios18.noneDetail}</Middle>
      <View style={[art.create, { top: 465, borderRadius: 7 }]}><RNText allowFontScaling={false} style={art.createText}>{w.make.create}</RNText></View>
    </>
  );
}

const KIND18_ICONS = [{ icon: "clock", color: c.blue }, { icon: "clock", color: c.blue }, { icon: "moon", color: c.bed }, { icon: "home", color: c.blue }, { icon: "home", color: c.blue }, { icon: "home", color: c.blue }, { icon: "mail", color: c.mail }, null, { icon: "credit-card", color: c.icon }] as const;
const KIND18_Y = [204, 258, 313, 399, 453, 508, 594, 648, 734];

function Kinds18({ w }: { w: AppleWords }) {
  const wrap = w.ios18.kinds[7][2] ? 14 : 0;
  return (
    <View style={{ position: "absolute", left: 0, right: 0, top: -KINDS18_UP }}>
      <Box y={177} h={163} style={art.group18} />
      <Box y={372} h={163} style={art.group18} />
      <Box y={567} h={109 + wrap} style={art.group18} />
      <Box y={708 + wrap} h={60} style={art.group18} />
      {w.ios18.kinds.map(([name, example, more], i) => {
        const y = KIND18_Y[i] + (i > 7 ? wrap : 0);
        const middle = y + (more ? 7 : 0);
        const kind = KIND18_ICONS[i];
        return (
          <View key={name}>
            {kind ? <Feather name={kind.icon} size={22} color={kind.color} style={{ position: "absolute", left: 30, top: middle - 11 }} /> : <Bubble x={28} y={middle} color={c.green} />}
            <T x={64} y={y - 9} size={15}>{name}</T>
            <T x={64} y={y + 11} size={11} color={c.grey}>{example}</T>
            {more ? <T x={64} y={y + 25} size={11} color={c.grey}>{more}</T> : null}
            <Chevron y={middle} />
          </View>
        );
      })}
      {[231, 286, 426, 481, 621].map((y) => <Line key={y} y={y} x={64} w={278} />)}
    </View>
  );
}

function When18({ w, asking, rwf, now }: { w: AppleWords; asking?: boolean; rwf?: boolean; now?: boolean }) {
  const extra = 7 * (w.make.ask.length - 2);
  return (
    <>
      <Sheet18 />
      <Bar18 back={w.ios18.back} next={w.make.next} off={!rwf || asking} />
      <T x={18} y={143} size={19} bold>{w.make.when}</T>
      <Box y={165} h={39} style={art.group18} />
      <T x={36} y={185} size={15}>{w.make.sender}</T>
      <Value y={185}>{w.make.choose}</Value>
      <Box y={236} h={39} style={art.group18} />
      <T x={36} y={256} size={15}>{w.make.contains}</T>
      <Value y={256}>{rwf && !asking ? "RWF" : w.make.choose}</Value>
      <Box y={307} h={78} style={art.group18} />
      <T x={36} y={326} size={15}>{w.make.confirm}</T>
      <Line y={345} x={36} w={306} />
      <T x={36} y={366} size={15}>{w.make.now}</T>
      <View testID={now ? "run-now" : "run-confirm"} style={{ position: "absolute", left: 304, top: (now ? 366 : 326) - 10 }}><Feather name="check" size={20} color={c.blue} /></View>
      {asking ? (
        <>
          <View style={art.shade} />
          <View style={[art.ask, { left: 59, right: 59, top: 187 - extra, height: 163 + 2 * extra, borderRadius: 13 }]} />
          <Middle y={213 - extra} size={15} bold>{w.make.contains}</Middle>
          {w.make.ask.map((line, i) => <Middle key={line} y={233 - extra + 14 * i} size={11.5}>{line}</Middle>)}
          <View style={[art.field, { left: 73, right: 73, top: 273 + extra, height: 27, borderRadius: 6, backgroundColor: c.card }]} />
          <T x={79} y={287 + extra} size={12}>RWF</T>
          <Line y={318 + extra} x={59} w={242} />
          <View style={{ position: "absolute", left: 180, top: 318 + extra, width: 1, height: 32, backgroundColor: c.line }} />
          <T x={59} y={334 + extra} size={15} bold color={c.blue} style={{ width: 121, textAlign: "center" }}>{w.make.cancel}</T>
          <T x={180} y={334 + extra} size={15} color={c.blue} style={{ width: 121, textAlign: "center" }}>{w.make.done}</T>
          <View style={[art.keyboard, { borderTopLeftRadius: 0, borderTopRightRadius: 0 }]} />
        </>
      ) : null}
    </>
  );
}

function Pick18({ w }: { w: AppleWords }) {
  return (
    <>
      <Sheet18 />
      <Bar18 back="" />
      <T x={14} y={136} size={29} bold>{w.make.title[0]}</T>
      <T x={14} y={173} size={29} bold>{w.make.title[1]}</T>
      <View style={[art.field, { left: 14, right: 14, top: 199, height: 32, borderRadius: 9, backgroundColor: c.banner }]} />
      <Feather name="search" size={16} color={c.grey} style={{ position: "absolute", left: 21, top: 207 }} />
      <T x={42} y={215} size={15} color={c.grey}>{w.add.search}</T>
      <T x={48} y={260} size={17} bold>{w.make.start}</T>
      <Tile x={14} y={282} color={c.dash} ink={c.grey} icon="plus" ios18 lines={w.ios18.blank} />
      <ShortcutIcon x={19} y={429} size={21} outline />
      <T x={48} y={429} size={17} bold>{w.make.mine}</T>
      <Tile x={14} y={450} color={c.folder18} ink={c.card} icon="folder" ios18 lines={w.make.folder} />
      <Tile x={174} y={450} color={c.tile} ink={c.card} icon="shortcut" ios18 lines={["OneLedger", "Capture"]} />
    </>
  );
}

function Made18({ w }: { w: AppleWords }) {
  return (
    <>
      <Add18 />
      <T x={14} y={111} size={29} bold>{w.automation}</T>
      <T x={14} y={159} size={19} bold>{w.personal}</T>
      <Box y={180} h={125} style={{ borderRadius: 10 }} />
      <Bubble x={32} y={210} color={c.green} />
      <Feather name="arrow-right" size={19} color={c.chevron} style={{ position: "absolute", left: 66, top: 201 }} />
      <ShortcutIcon x={97} y={210} size={26} outline />
      <T x={32} y={247} size={15} bold>{w.make.row[0]}</T>
      <T x={32} y={266} size={15} bold>{w.make.row[1]}</T>
      <T x={32} y={286} size={12} color={c.grey}>{CAPTURE_SHORTCUT_NAME}</T>
      <Chevron y={243} />
    </>
  );
}

/** A page Apple slides up over the last one. */
const Sheet = ({ color = c.page }: { color?: string }) => <><View style={art.behind} /><View style={[art.sheet, { backgroundColor: color }]} /></>;

function Pill({ x, y, faint, children }: { x: number; y: number; faint?: boolean; children: string }) {
  return (
    <View style={[art.pill, { left: x, top: y - 12 }]}>
      <RNText allowFontScaling={false} style={{ fontSize: 17, lineHeight: 22, color: c.blue, opacity: faint ? 0.45 : 1 }}>{children}</RNText>
    </View>
  );
}

const art = StyleSheet.create({
  box: { position: "absolute", left: 14, right: 14, borderRadius: 26, borderCurve: "continuous", backgroundColor: c.card },
  circle: { position: "absolute", width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.button, alignItems: "center", justifyContent: "center" },
  edit: { position: "absolute", top: 56, right: 14, height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: c.line, backgroundColor: c.button, alignItems: "center", justifyContent: "center" },
  editText: { fontSize: 15, color: c.ink },
  blank: { position: "absolute", height: 10, borderRadius: 5, backgroundColor: c.banner },
  banner: { position: "absolute", left: 23, right: 23, top: 283, height: 33, borderRadius: 17, backgroundColor: c.banner },
  arrow: { position: "absolute", width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: c.blue, alignItems: "center", justifyContent: "center" },
  pill: { position: "absolute", height: 24, paddingHorizontal: 6, borderRadius: 8, backgroundColor: c.pill, justifyContent: "center" },
  track: { position: "absolute", width: 57, height: 25, borderRadius: 13, padding: 1.5 },
  thumb: { width: 34, height: 22, borderRadius: 11, backgroundColor: c.card },
  group: { left: 18, right: 18, borderRadius: 24 },
  create: { position: "absolute", top: 472, alignSelf: "center", height: 45, paddingHorizontal: 18, borderRadius: 23, backgroundColor: c.blue, justifyContent: "center" },
  wide: { position: "absolute", left: 20, right: 20, height: 45, borderRadius: 23, backgroundColor: c.blue, flexDirection: "row", gap: 9, alignItems: "center", justifyContent: "center" },
  plus: { width: 16, height: 16, borderRadius: 8, backgroundColor: c.card, alignItems: "center", justifyContent: "center" },
  fact: { position: "absolute", left: 22, width: 25, height: 25, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  createText: { fontSize: 15, fontWeight: "600", color: c.card },
  next: { position: "absolute", top: 71, right: 15, height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: c.off, justifyContent: "center" },
  nextText: { fontSize: 15, fontWeight: "600", color: c.card },
  behind: { ...StyleSheet.absoluteFill, backgroundColor: c.off },
  sheet: { position: "absolute", left: 0, right: 0, top: 55, bottom: 0, borderTopLeftRadius: 36, borderTopRightRadius: 36 },
  behind18: { position: "absolute", left: 14, right: 14, top: 55, height: 30, borderRadius: 10, backgroundColor: c.off },
  sheet18: { position: "absolute", left: 0, right: 0, top: 64, bottom: 0, borderTopLeftRadius: 11, borderTopRightRadius: 11 },
  group18: { left: 18, right: 18, borderRadius: 10 },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: c.shade },
  ask: { position: "absolute", left: 37, right: 37, borderRadius: 34, backgroundColor: c.panel },
  field: { position: "absolute", height: 43, borderRadius: 22, backgroundColor: c.field },
  keyboard: { position: "absolute", left: 0, right: 0, top: 483, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.dash },
  tile: { position: "absolute", width: 151, height: 100, borderRadius: 26 },
  tile18: { width: 152, height: 107, borderRadius: 14 },
  tileIcon: { position: "absolute", left: 15, top: 13 },
  badge: { position: "absolute", right: 14, top: 13, width: 26, height: 26, borderRadius: 13, backgroundColor: c.badge, alignItems: "center", justifyContent: "center" },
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

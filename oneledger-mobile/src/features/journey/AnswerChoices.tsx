// Five questions, five different ways to answer: stepping stones, rocks, a climb of flags,
// pictures and coins. Each choice is a radio button or checkbox with its words as the label.
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Ellipse, G, Path, Polyline, Rect, Text as SvgText } from "react-native-svg";

import { Text } from "@/components/ds";
import { PressableScale } from "@/components/ds/PressableScale";
import { useMotionReduced } from "@/motion/preferences";
import { journey as c } from "@/theme/journey-art";
import { fonts } from "@/theme/typography";

import { useJourneyInk } from "./look";

export type Question = "intent" | "challenges" | "goals" | "habits" | "providers";
type Option = { id: string; label: string };
type Mark = { id: string; on: boolean; small: boolean };

const line = { fill: "none", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

function Stone({ on }: Mark) {
  const { ink } = useJourneyInk();
  return (
    <Svg width={34} height={34} viewBox="0 0 34 34">
      <Ellipse cx={17} cy={19} rx={14} ry={11} fill={on ? c.amber : "none"} stroke={on ? c.amber : ink} strokeWidth={2.2} />
      {on ? <Path d="M10.5 18.5l4.5 4 8-8.5" {...line} stroke={c.onAmber} /> : null}
    </Svg>
  );
}

function Rock({ on, small }: Mark) {
  const { ink } = useJourneyInk();
  return (
    <Svg width={small ? 60 : 76} height={small ? 38 : 48} viewBox="0 0 76 48">
      <Path d="M6 42q-6-24 20-33q30-9 40 12q10 13 3 21z" fill={on ? c.amber : "none"} stroke={on ? c.amber : ink} strokeWidth={2.4} strokeLinejoin="round" />
      {on ? <Path d="M27 29l8 7 15-16" {...line} stroke={c.onAmber} strokeWidth={3} /> : null}
    </Svg>
  );
}

function Flag({ on }: Mark) {
  const { ink } = useJourneyInk();
  return (
    <Svg width={32} height={32} viewBox="0 0 34 34">
      <Path d="M8 31V4" {...line} stroke={on ? c.amber : ink} />
      <Path d="M10 5h20l-6 7 6 7H10z" fill={on ? c.amber : "none"} stroke={on ? c.amber : ink} strokeWidth={2.2} strokeLinejoin="round" />
    </Svg>
  );
}

const HABIT_ART: Record<string, (colour: string) => React.ReactNode> = {
  momo_messages: () => <><Rect x={13} y={5} width={22} height={38} rx={5} /><Path d="M19 17h10M19 24h10M19 31h6" /></>,
  bank_app: () => <Path d="M7 18L24 7l17 11zM12 22v13M20 22v13M28 22v13M36 22v13M7 41h34" />,
  notes_spreadsheet: () => <><Rect x={8} y={9} width={32} height={30} rx={3} /><Path d="M8 19h32M8 29h32M21 9v30" /></>,
  other_app: () => <><Rect x={8} y={8} width={13} height={13} rx={4} /><Rect x={27} y={8} width={13} height={13} rx={4} /><Rect x={8} y={27} width={13} height={13} rx={4} /><Circle cx={33.5} cy={33.5} r={6.5} /></>,
  manual_records: () => <Path d="M12 7h24v34H12zM18 7v34M24 16h7M24 23h7" />,
  no_tracking: () => <><Circle cx={24} cy={24} r={17} strokeDasharray="4 6" /><Path d="M19 19a5 5 0 1 1 7 6q-2 1-2 4M24 34v.5" /></>,
};

function Habit({ id, on, small }: Mark) {
  const { ink } = useJourneyInk();
  const size = small ? 42 : 50;
  const colour = on ? c.onAmber : ink;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.amber : "transparent" }}>
      <Svg width={on ? size - 14 : size - 2} height={on ? size - 14 : size - 2} viewBox="0 0 48 48">
        <G {...line} stroke={colour}>{HABIT_ART[id]?.(colour)}</G>
      </Svg>
    </View>
  );
}

const COIN_LETTER: Record<string, string> = { mtn_momo: "M", airtel_money: "A" };
const COIN_ART: Record<string, string> = { bank: "M13 21l11-8 11 8zM17 24v9M24 24v9M31 24v9M13 36h22", other: "M14 24h.5M24 24h.5M34 24h.5" };

function Coin({ id, on, small }: Mark) {
  const { ink } = useJourneyInk();
  const size = small ? 62 : 76;
  const colour = on ? c.onAmber : ink;
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Circle cx={24} cy={24} r={22} fill={on ? c.amber : "none"} stroke={on ? c.amber : ink} strokeWidth={2} />
      {COIN_LETTER[id] ? <SvgText x={24} y={31} textAnchor="middle" fontSize={21} fontFamily={fonts.bold} fill={colour}>{COIN_LETTER[id]}</SvgText> : null}
      {id === "cash" ? <G {...line} stroke={colour}><Rect x={10} y={15} width={28} height={18} rx={3} /><Circle cx={24} cy={24} r={4.5} /></G> : null}
      {COIN_ART[id] ? <Path d={COIN_ART[id]} {...line} stroke={colour} strokeWidth={id === "other" ? 5 : 2.6} /> : null}
    </Svg>
  );
}

const MARKS: Record<Question, (m: Mark) => React.ReactNode> = { intent: Stone, challenges: Rock, goals: Flag, habits: Habit, providers: Coin };
const ZIG = [0, 40, 68, 40, 6, 34];

/** How long the line spends with each choice: drawing itself round it, then fading on to the next. */
export const BECKON_MS = 1800;
/** The fade from one choice to the next, at the end of each turn. */
export const BECKON_MOVE_MS = 400;
const TRACE = 1 - BECKON_MOVE_MS / BECKON_MS;
/** The line round each choice. */
export const BECKON_STROKE = 2.5;
const BECKON_RADIUS = 18;

/**
 * Where the line is when the turn is at `phase`, which runs 0 to `count` and starts again. For
 * choice `index`: `drawn` is how much of the loop round it is drawn (0 to 1), `shown` its opacity.
 * On its turn the line draws itself all the way round, eased, then fades while the next begins.
 */
export function beckonTrace(phase: number, index: number, count: number): { drawn: number; shown: number } {
  "worklet";
  if (count < 1) return { drawn: 0, shown: 0 };
  const at = Math.floor(phase) % count;
  if (index !== at) return { drawn: 0, shown: 0 };
  const f = phase - Math.floor(phase);
  if (f >= TRACE) return { drawn: 1, shown: 1 - (f - TRACE) / (1 - TRACE) };
  const x = f / TRACE;
  return { drawn: x * x * (3 - 2 * x), shown: 1 };
}

/** Length of a rounded rectangle's outline. */
export const outlineLength = (width: number, height: number, radius: number): number => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  return 2 * (width + height) - 8 * r + 2 * Math.PI * r;
};

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/**
 * A thin amber line that draws itself round one choice, then moves on. Decorative: never
 * touched, never read out. With reduced motion the first choice keeps a whole, still outline.
 */
function Beckon({ phase, index, count, still }: { phase: SharedValue<number>; index: number; count: number; still: boolean }) {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const inset = BECKON_STROKE / 2;
  const width = box ? Math.max(0, box.width - BECKON_STROKE) : 0;
  const height = box ? Math.max(0, box.height - BECKON_STROKE) : 0;
  const length = outlineLength(width, height, BECKON_RADIUS);
  const fade = useAnimatedStyle(() => ({ opacity: still ? (index === 0 ? 1 : 0) : beckonTrace(phase.value, index, count).shown }));
  const trace = useAnimatedProps(() => ({ strokeDashoffset: still ? 0 : length * (1 - beckonTrace(phase.value, index, count).drawn) }));
  return (
    <Animated.View
      testID="beckon"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; if (!box || box.width !== w || box.height !== h) setBox({ width: w, height: h }); }}
      style={[styles.beckon, fade]}
    >
      {box && length > 0 ? (
        <Svg width={box.width} height={box.height}>
          {/* Starts along the top, by the left corner, and runs clockwise, like a pen going round. */}
          <AnimatedRect x={inset} y={inset} width={width} height={height} rx={BECKON_RADIUS} ry={BECKON_RADIUS} fill="none" stroke={c.amber} strokeWidth={BECKON_STROKE} strokeLinecap="round" strokeDasharray={`${length} ${length}`} animatedProps={trace} />
        </Svg>
      ) : null}
    </Animated.View>
  );
}

/**
 * `full`: as many as allowed are chosen, so the others rest until one is removed.
 * `beckon`: a line traces round each choice in turn to suggest tapping them, until one is
 * chosen. With reduced motion it stays, whole and unmoving, round the first.
 */
export function AnswerChoices({ question, options, selected, full = false, beckon = false, onToggle }: { question: Question; options: readonly Option[]; selected: readonly string[]; full?: boolean; beckon?: boolean; onToggle(id: string): void }) {
  const { ink } = useJourneyInk();
  const { height, fontScale } = useWindowDimensions();
  const small = height < 700;
  const draw = MARKS[question];
  const role = question === "intent" ? "radio" : "checkbox";
  const rows = question === "intent" || question === "goals";
  const grid = question === "challenges" || question === "habits";
  const row = small ? 44 : 50;
  const still = useMotionReduced();
  const phase = useSharedValue(0);
  const count = options.length;
  useEffect(() => {
    if (!beckon || still || count < 2) return;
    phase.value = 0;
    phase.value = withRepeat(withTiming(count, { duration: count * BECKON_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(phase);
  }, [beckon, still, count, phase]);

  return (
    <View
      accessibilityRole={question === "intent" ? "radiogroup" : undefined}
      style={[styles.list, grid && styles.grid, question === "providers" && styles.coins, question === "goals" && styles.climb]}
    >
      {/* The stepping stones are joined by a dotted way; larger text moves the rows, so it goes. */}
      {question === "intent" && fontScale <= 1.15 ? (
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          <Polyline points={options.map((_, i) => `${ZIG[i % ZIG.length] + 17},${i * row + row / 2}`).join(" ")} fill="none" stroke={ink} strokeWidth={2.5} strokeDasharray="1 9" strokeLinecap="round" opacity={0.55} />
        </Svg>
      ) : null}
      {options.map((o, i) => {
        const on = selected.includes(o.id);
        const resting = full && !on;
        return (
          <PressableScale
            key={o.id}
            accessibilityRole={role}
            accessibilityLabel={o.label}
            accessibilityState={{ checked: on, disabled: resting }}
            disabled={resting}
            onPress={() => onToggle(o.id)}
            style={[
              resting && styles.resting,
              rows && [styles.row, { minHeight: row, marginLeft: question === "intent" ? ZIG[i % ZIG.length] : i * (small ? 12 : 17) }],
              grid && [styles.cell, { minHeight: small ? 82 : 96 }],
              question === "providers" && [styles.coin, { width: small ? 92 : 104 }],
            ]}
          >
            {beckon ? <Beckon phase={phase} index={i} count={count} still={still} /> : null}
            {draw({ id: o.id, on, small })}
            <Text style={[styles.label, { color: ink }, { fontSize: rows ? (small ? 15 : 16) : small ? 13 : 14 }, rows ? styles.beside : styles.under, on && styles.on]}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  coins: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 8, rowGap: 14, marginTop: 22 },
  climb: { flexDirection: "column-reverse" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  cell: { width: "48%", alignItems: "center", gap: 5 },
  coin: { alignItems: "center", gap: 8 },
  label: { fontFamily: fonts.medium },
  beside: { flexShrink: 1 },
  under: { textAlign: "center" },
  on: { fontFamily: fonts.bold },
  resting: { opacity: 0.4 },
  beckon: { position: "absolute", top: -6, bottom: -6, left: -8, right: -8 },
});

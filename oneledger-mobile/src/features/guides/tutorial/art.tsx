import Feather from "@expo/vector-icons/Feather";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, Text as RNText, View, type StyleProp, type TextStyle } from "react-native";
import Animated, { cubicBezier, type CSSAnimationKeyframes } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";

import { useMotionReduced } from "@/motion/preferences";
import { curve } from "@/motion/tokens";
import { PHONE_ART as c } from "@/theme/tokens";
import { fonts } from "@/theme/typography";

// Pieces for drawing OneLedger's own screens on the tutorials' phone (quick-action-guides'
// PhoneStage). They are pictures: the step's words beside the phone carry the meaning, and are
// what VoiceOver reads. The phone looks the same in both themes.

/** Text in a drawing keeps its size, whatever text size the person uses. */
export function T({ size = 10, weight = "medium", color = c.ink, lines = 1, style, children }: { size?: number; weight?: keyof typeof fonts; color?: string; lines?: number; style?: StyleProp<TextStyle>; children: ReactNode }) {
  return <RNText allowFontScaling={false} numberOfLines={lines} style={[{ fontFamily: fonts[weight], fontSize: size, lineHeight: Math.round(size * 1.25), color }, style]}>{children}</RNText>;
}

/** Something that arrives a moment after the picture does. Simply there with Reduce Motion on. */
export function Arrive({ from = "below", delay = 500, children }: { from?: "above" | "below"; delay?: number; children: ReactNode }) {
  const reduced = useMotionReduced();
  const name: CSSAnimationKeyframes = { from: { opacity: 0, transform: [{ translateY: from === "above" ? -40 : 16 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };
  return <Animated.View style={reduced ? null : { animationName: name, animationDuration: 480, animationDelay: delay, animationTimingFunction: cubicBezier(...curve.enter), animationFillMode: "both" }}>{children}</Animated.View>;
}

/** A page of the app: its ground, the time and whatever is on it. */
export function AppPage({ children }: { children: ReactNode }) {
  return (
    <View style={styles.page}>
      <View style={styles.status}><T weight="semibold">9:41</T><Feather name="wifi" size={11} color={c.ink} /></View>
      {children}
    </View>
  );
}

export const Bar = ({ width, height = 7, color = c.line }: { width: number; height?: number; color?: string }) => <View style={{ width, height, borderRadius: height / 2, backgroundColor: color }} />;

export function Tile({ hot = false, children }: { hot?: boolean; children: ReactNode }) {
  return <View style={[styles.tile, hot && styles.tileHot]}>{children}</View>;
}

export function Disc({ icon, size = 26, color = c.sheet, ink = c.olive }: { icon: ComponentProps<typeof Feather>["name"]; size?: number; color?: string; ink?: string }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: color }}><Feather name={icon} size={size * 0.52} color={ink} /></View>;
}

/** A notification banner, as either phone shows one. */
export function Banner({ title, body, when }: { title: string; body: string; when: string }) {
  return (
    <View style={styles.banner}>
      <Disc icon="message-circle" color={c.lime} ink={c.ink} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6 }}><T weight="semibold">{title}</T><T size={8.5} color={c.muted}>{when}</T></View>
        <T size={9.5} lines={2}>{body}</T>
      </View>
    </View>
  );
}

const TURN: CSSAnimationKeyframes = { from: { transform: [{ rotate: "0deg" }] }, to: { transform: [{ rotate: "360deg" }] } };
/** Home's tracking ring (ios-shortcuts/TrackingRing), at the drawing's size. */
export function Ring({ size }: { size: number }) {
  const reduced = useMotionReduced();
  const r = (size - 3) / 2;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}><Circle cx={size / 2} cy={size / 2} r={r} fill={c.paper} stroke={c.line} strokeWidth={2.5} /></Svg>
      <Animated.View style={[StyleSheet.absoluteFill, reduced ? null : { animationName: TURN, animationDuration: "1.6s", animationIterationCount: "infinite", animationTimingFunction: "linear" }]}>
        <Svg width={size} height={size}><Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={c.orange} strokeWidth={2.5} strokeLinecap="round" strokeDasharray={`${2 * Math.PI * r * 0.3} ${2 * Math.PI * r}`} /></Svg>
      </Animated.View>
      <Svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24"><Path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" fill="none" stroke={c.orange} strokeWidth={2.4} strokeLinejoin="round" /></Svg>
    </View>
  );
}

/** A setup list: what is done is ticked, and the step being shown stands out. */
export function Checklist({ steps, at }: { steps: string[]; at: number }) {
  return <>{steps.map((label, i) => (
    <Tile key={label} hot={i === at}>
      {i < at ? <Disc icon="check" size={22} color={c.lime} ink={c.ink} /> : <View style={[styles.number, i === at && styles.numberHot]}><T weight="semibold" color={i === at ? c.paper : c.muted}>{i + 1}</T></View>}
      <T size={11} weight={i === at ? "semibold" : "medium"} color={i === at ? c.ink : c.muted} lines={2} style={{ flex: 1 }}>{label}</T>
    </Tile>
  ))}</>;
}

export const BigButton = ({ label }: { label: string }) => <View style={styles.button}><T size={11.5} weight="semibold">{label}</T></View>;

const SLIDE: CSSAnimationKeyframes = { from: { transform: [{ translateX: 0 }] }, to: { transform: [{ translateX: 22 }] } };
const LIGHT: CSSAnimationKeyframes = { from: { opacity: 0 }, to: { opacity: 1 } };
/** A switch that turns on as the finger taps it. */
export function Switch() {
  const reduced = useMotionReduced();
  const run = { animationDuration: 260, animationDelay: 1050, animationFillMode: "both" as const };
  return (
    <View style={styles.switch}>
      <Animated.View style={[styles.switchOn, reduced ? null : { animationName: LIGHT, ...run }]} />
      <Animated.View style={[styles.knob, reduced ? { transform: [{ translateX: 22 }] } : { animationName: SLIDE, ...run }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFill, backgroundColor: c.cream, paddingTop: 36, paddingHorizontal: 12, gap: 8 },
  status: { position: "absolute", top: 10, left: 22, right: 20, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tile: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 9, paddingVertical: 8, borderRadius: 13, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper },
  tileHot: { borderWidth: 2, borderColor: c.lime },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, padding: 9, borderRadius: 18, backgroundColor: c.paper, boxShadow: "0 4px 12px rgba(0, 0, 0, 0.22)" },
  number: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: c.sheet },
  numberHot: { backgroundColor: c.ink },
  button: { height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.orange, paddingHorizontal: 8 },
  switch: { width: 52, height: 30, borderRadius: 15, overflow: "hidden", backgroundColor: c.line, justifyContent: "center" },
  switchOn: { ...StyleSheet.absoluteFill, backgroundColor: c.lime },
  knob: { width: 24, height: 24, marginLeft: 3, borderRadius: 12, backgroundColor: c.paper, boxShadow: "0 1px 3px rgba(0, 0, 0, 0.3)" },
});

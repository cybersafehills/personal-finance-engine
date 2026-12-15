// The sky and the far mountain behind the ground.
import { memo, useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import { journey } from "@/theme/journey-art";

import { H, W, mountainAt, skyContours, stars, type Layout } from "./geometry";
import { TRAVEL } from "./Ground";
import { SKIES, isNight } from "./steps";

const OneSky = memo(function OneSky({ step, width, height }: { step: number; width: number; height: number }) {
  const [top, horizon, glow] = SKIES[step];
  const colour = isNight(step) ? "rgb(214,103,12)" : "rgb(236,124,30)";
  return (
    <>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`sky${step}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={top} />
            <Stop offset="0.36" stopColor={top} />
            <Stop offset="0.82" stopColor={horizon} />
          </LinearGradient>
          <RadialGradient id={`glow${step}`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={colour} stopOpacity={glow} />
            <Stop offset="1" stopColor={colour} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill={`url(#sky${step})`} />
        <Ellipse cx={width * 0.74} cy={height * 0.78} rx={width * 1.25} ry={height * 0.36} fill={`url(#glow${step})`} />
      </Svg>
      <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" style={StyleSheet.absoluteFill}>
        {stars(step).map((s, k) => <Circle key={k} cx={s.x} cy={s.y} r={s.r} fill={journey.nightInk} opacity={s.opacity} />)}
        {skyContours(step).map((d, k) => <Path key={k} d={d} fill="none" stroke={journey.amber} strokeWidth={1.5} opacity={0.26} />)}
      </Svg>
    </>
  );
});

/** The new sky fades in over the one being left. */
export function Sky({ step, width, height, still }: { step: number; width: number; height: number; still: boolean }) {
  const [seen, setSeen] = useState({ from: step, to: step });
  if (seen.to !== step) setSeen({ from: seen.to, to: step });
  return (
    <>
      {(seen.from === step ? [step] : [seen.from, step]).map((i) => (
        <Animated.View key={i} style={StyleSheet.absoluteFill} entering={i === step && !still ? FadeIn.duration(700) : undefined}>
          <OneSky step={i} width={width} height={height} />
        </Animated.View>
      ))}
    </>
  );
}

const BOX = { width: 460, height: 230 };
/** How far the mountain sinks on the screens that carry a list above it: [normal, short]. */
const SINK: Record<number, readonly [number, number]> = { 13: [42, 90], 14: [120, 140] };

export function Mountain({ step, layout, screenWidth, still }: { step: number; layout: Layout; screenWidth: number; still: boolean }) {
  const { scale: unit, drop, compact } = layout;
  const at = mountainAt(step);
  const tx = (at.x - W / 2) * unit;
  const ty = (SINK[step]?.[compact ? 1 : 0] ?? 0) * unit;
  const x = useSharedValue(tx);
  const y = useSharedValue(ty);
  const size = useSharedValue(at.scale);
  useEffect(() => {
    const go = (value: number) => (still ? value : withTiming(value, TRAVEL));
    x.value = go(tx);
    y.value = go(ty);
    size.value = go(at.scale);
  }, [tx, ty, at.scale, still, x, y, size]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: size.value }] }));

  const night = isNight(step);
  const ink = night ? journey.nightInk : journey.dayInk;
  return (
    <Animated.View
      style={[{ position: "absolute", left: screenWidth / 2 - (BOX.width / 2) * unit, bottom: (H - 668) * unit - drop, width: BOX.width * unit, height: BOX.height * unit, transformOrigin: "bottom" }, move]}
    >
      <Svg width={BOX.width * unit} height={BOX.height * unit} viewBox={`${-BOX.width / 2} ${-BOX.height} ${BOX.width} ${BOX.height}`}>
        <Path d="M-230 0L-70 -150L-38 -128L0 -186L52 -120L76 -136L230 0z" fill={night ? journey.nightMountain : journey.dayMountain} opacity={night ? 0.55 : 0.5} />
        <Path d="M-28 -150L0 -186L27 -152L10 -158L0 -146L-12 -160z" fill={journey.cream} opacity={night ? 0.55 : 0.9} />
        {step > 3 ? (
          <>
            <Path d="M0 -186v-30" stroke={ink} strokeWidth={3} />
            <Path d="M1 -216l24 8-24 9z" fill={journey.amber} />
          </>
        ) : null}
      </Svg>
    </Animated.View>
  );
}

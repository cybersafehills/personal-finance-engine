// The ground, drawn one screen-wide tile at a time so only the steps in view are ever held
// as pictures. The tiles sit side by side and slide together; the amber "walked" path is a
// separate row that is uncovered up to where Fold stands.
import { memo, useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Ellipse, G, Path } from "react-native-svg";

import { FOLD_ASSETS } from "@/components/brand/fold";
import type { Answers } from "@/features/growth/flow";
import { journey } from "@/theme/journey-art";

import { GROUND_TOP, H, HILLS, N, PY, ROAD, W, walkedTo, type Layout } from "./geometry";
import { Landmark } from "./Landmarks";
import { Marks } from "./Marks";
import { CAST, FEET } from "./steps";

export const TRAVEL = { duration: 900, easing: Easing.bezier(0.6, 0, 0.2, 1) };

type TileProps = { tile: number; width: number; height: number; left: number };

function Canvas({ tile, width, height, left, children }: TileProps & { children: ReactNode }) {
  return (
    <Svg width={width} height={height} viewBox={`${tile * W} ${GROUND_TOP} ${W} ${H - GROUND_TOP}`} preserveAspectRatio="none" style={[styles.tile, { left }]}>
      {children}
    </Svg>
  );
}

/** A tile also draws its neighbours' things, so what overhangs an edge is not cut off. */
const stepsAround = (tile: number) => [tile - 1, tile, tile + 1].filter((i) => i >= 0 && i < N);

function Tree({ x, y, s, fill }: { x: number; y: number; s: number; fill: string }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${s})`}>
      <Path d="M0 0V-34" stroke={journey.trunk} strokeWidth={5} strokeLinecap="round" />
      <Path d="M0 -92C26 -66 30 -30 0 -26C-30 -30 -26 -66 0 -92Z" fill={fill} />
    </G>
  );
}

/** Hills, trees and the road. */
const Behind = memo(function Behind({ night, ...props }: TileProps & { night: boolean }) {
  return (
    <Canvas {...props}>
      <Path d={HILLS.far} fill="rgba(107,127,38,0.55)" />
      <Path d={HILLS.near} fill="rgba(77,94,32,0.85)" />
      {stepsAround(props.tile).map((i) => (
        <G key={i}>
          <Tree x={i * W + 22} y={PY[i] - 30 + (i % 3) * 12} s={0.45 + i * 0.038} fill={i % 3 === 1 ? journey.amber : night ? journey.leafDark : journey.leaf} />
          {i > 2 ? <Tree x={i * W + 366} y={PY[i] - 26} s={0.3 + i * 0.03} fill={i % 3 === 2 ? journey.autumn : night ? journey.leafNight : journey.leafDay} /> : null}
        </G>
      ))}
      <Path d={ROAD} fill="none" stroke={journey.sand} strokeWidth={32} strokeLinecap="round" />
      <Path d={ROAD} fill="none" stroke={journey.olive} strokeWidth={3} strokeDasharray="3 13" strokeLinecap="round" />
    </Canvas>
  );
});

const Walked = memo(function Walked(props: TileProps) {
  return (
    <Canvas {...props}>
      <Path d={ROAD} fill="none" stroke={journey.amber} strokeWidth={13} strokeLinecap="round" />
    </Canvas>
  );
});

function Shadow({ step }: { step: number }) {
  const [pose, x, drop, h] = CAST[step];
  const width = (h * FOLD_ASSETS[pose].width) / FOLD_ASSETS[pose].height;
  const [centre, spread] = FEET[pose];
  return <Ellipse cx={step * W + x + (centre - 0.5) * width} cy={PY[step] + drop - 4} rx={width * spread * 0.5} ry={7} fill={journey.shadow} opacity={0.26} />;
}

/** Landmarks, what the person answered, Fold's shadow and the nearest hill. */
const InFront = memo(function InFront({ shadowStep, answers, ...props }: TileProps & { shadowStep: number | null; answers?: Answers }) {
  return (
    <Canvas {...props}>
      {stepsAround(props.tile).map((i) => <Landmark key={i} step={i} />)}
      {answers ? stepsAround(props.tile).map((i) => <Marks key={i} step={i} answers={answers} />) : null}
      {shadowStep !== null ? <Shadow step={shadowStep} /> : null}
      <Path d={HILLS.front} fill={journey.frontHill} />
    </Canvas>
  );
});

export function Ground({ step, night, layout, screenWidth, still, answers }: { step: number; night: boolean; layout: Layout; screenWidth: number; still: boolean; answers?: Answers }) {
  const { stepWidth, groundHeight, scale, drop, showFold } = layout;
  // The tiles cover the step being left as well as the one being walked to.
  const [seen, setSeen] = useState({ from: step, to: step });
  if (seen.to !== step) setSeen({ from: seen.to, to: step });
  const first = Math.max(-1, Math.min(seen.from, step) - 1);
  const last = Math.min(N, Math.max(seen.from, step) + 1);
  const tiles = Array.from({ length: last - first + 1 }, (_, k) => first + k);

  // The walked row starts one step to the left of the first step, like the tiles beside it.
  const x = useSharedValue(-step * stepWidth);
  const walked = useSharedValue(walkedTo(step) * scale + stepWidth);
  useEffect(() => {
    // Only a step to a neighbour is walked; a jump, a resize or reduced motion just arrives.
    const walk = !still && Math.abs(seen.to - seen.from) === 1;
    const go = (value: number) => (walk ? withTiming(value, TRAVEL) : value);
    x.value = go(-step * stepWidth);
    walked.value = go(walkedTo(step) * scale + stepWidth);
  }, [step, stepWidth, scale, still, seen, x, walked]);

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const uncover = useAnimatedStyle(() => ({ width: walked.value }));
  const size = { width: stepWidth, height: groundHeight };

  return (
    <View style={[styles.ground, { height: groundHeight, bottom: -drop }]}>
      <Animated.View style={[styles.slide, { left: (screenWidth - stepWidth) / 2 }, slide]}>
        {tiles.map((t) => <Behind key={`b${t}`} tile={t} night={night} left={t * stepWidth} {...size} />)}
        <Animated.View style={[styles.walked, { left: -stepWidth }, uncover]}>
          {tiles.map((t) => <Walked key={`w${t}`} tile={t} left={(t + 1) * stepWidth} {...size} />)}
        </Animated.View>
        {tiles.map((t) => <InFront key={`f${t}`} tile={t} left={t * stepWidth} shadowStep={showFold && Math.abs(t - step) <= 1 ? step : null} answers={answers} {...size} />)}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  ground: { position: "absolute", left: 0, right: 0 },
  slide: { position: "absolute", top: 0, bottom: 0 },
  tile: { position: "absolute", top: 0 },
  walked: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
});

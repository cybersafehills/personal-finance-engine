// What the person has told us, planted beside the path where they said it: a painted sign,
// rocks, flags and coins. Same design units as Landmarks.
import { Circle, G, Path, Text as SvgText } from "react-native-svg";

import type { Answers } from "@/features/growth/flow";
import { journey as c } from "@/theme/journey-art";
import { fonts } from "@/theme/typography";

import { PY, W } from "./geometry";
import { JOURNEY_STEPS } from "./steps";
import { lookup, useMessages } from "@/i18n";

const ROCKS: readonly (readonly [number, number])[] = [[58, -12], [96, -8], [128, -18], [300, -10], [334, -16], [28, -20], [160, -6]];
const COINS: Record<string, string> = { mtn_momo: c.coinMtn, airtel_money: c.coinAirtel, bank: c.water, cash: c.lime, other: c.sand };

export function Marks({ step, answers }: { step: number; answers: Answers }) {
  const id = JOURNEY_STEPS[step];
  const m = useMessages();
  const at = (x: number, dy: number) => `translate(${step * W + x} ${PY[step] + dy})`;

  if (id === "intent" && answers.intent) {
    return <SvgText transform={at(80, -10)} x={-4} y={-93} textAnchor="middle" fontSize={13} fontFamily={fonts.bold} fill={c.paperInk}>{lookup(m.sign, answers.intent)}</SvgText>;
  }
  if (id === "challenges") {
    return <>{(answers.challenges ?? []).slice(0, ROCKS.length).map((key, k) => (
      <G key={key} transform={at(...ROCKS[k])}>
        <Path d="M-22 0q-4-22 14-28q22-4 26 14q8 8 2 14z" fill={c.rock} />
        <Path d="M-10 -22q10-6 18 2" fill="none" stroke={c.rockShine} strokeWidth={3} strokeLinecap="round" />
      </G>
    ))}</>;
  }
  if (id === "goals") {
    return <>{(answers.goals ?? []).map((key, k) => (
      <G key={key} transform={at(236 + k * 28, -28 - (k % 2) * 16)}>
        <Path d="M0 0V-46" stroke={c.cream} strokeWidth={5} strokeLinecap="round" />
        <Path d="M2 -46l30 10-30 11z" fill={k % 2 ? c.flagLight : c.amber} />
      </G>
    ))}</>;
  }
  if (id === "providers") {
    return <>{(answers.providers ?? []).map((key, k) => (
      <Circle key={key} transform={at(26 + k * 22, -22 - (k % 2) * 8)} r={11} fill={COINS[key]} stroke={c.paperInk} strokeWidth={2} />
    ))}</>;
  }
  return null;
}

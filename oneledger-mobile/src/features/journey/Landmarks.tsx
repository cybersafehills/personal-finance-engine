// One thing to walk up to at each step. Drawn at the step's place on the path; (0,0) is the
// ground under it. Step 4 has none: its rocks come from the person's answers.
import type { ReactNode } from "react";
import { Circle, G, Path, Rect } from "react-native-svg";

import { journey as c } from "@/theme/journey-art";

import { PY, W } from "./geometry";

const post = (h: number, colour: string = c.wood) => <Path d={`M0 0V${-h}`} stroke={colour} strokeWidth={5} strokeLinecap="round" />;

const LANDMARKS: readonly (readonly [x: number, dy: number, draw: () => ReactNode])[] = [
  // the gate
  [214, -8, () => <>
    <Path d="M0 0V-92a46 46 0 0 1 92 0V0" fill="none" stroke={c.amber} strokeWidth={15} strokeLinecap="round" />
    <Path d="M14 0V-90a32 32 0 0 1 64 0V0z" fill={c.doorLight} opacity={0.85} />
  </>],
  // a message
  [70, -12, () => <>
    {post(54)}
    <Path d="M-26 -96h52a10 10 0 0 1 10 10v20a10 10 0 0 1-10 10h-34l-14 12v-12h-4a10 10 0 0 1-10-10v-20a10 10 0 0 1 10-10z" fill={c.cream} />
    <Path d="M-20 -82h40M-20 -70h26" stroke={c.moss} strokeWidth={4} strokeLinecap="round" />
  </>],
  // a signpost
  [80, -10, () => <>{post(96)}<Path d="M-44 -112h78l14 14-14 14h-78z" fill={c.sand} /></>],
  [0, 0, () => null],
  [270, -10, () => <Path d="M-60 6q60-52 130 0z" fill={c.leaf} />],
  // a lantern
  [300, -12, () => <>{post(64)}<Circle cy={-74} r={15} fill={c.lantern} /><Circle cy={-74} r={27} fill={c.lantern} opacity={0.22} /></>],
  // a market stall
  [62, -10, () => <>
    <Path d="M-40 0v-44h80V0z" fill={c.sand} />
    <Path d="M-50 -44l12-24h76l12 24z" fill={c.amber} />
    <Path d="M-26 -68l-6 24M2 -68v24M28 -68l6 24" stroke={c.cream} strokeWidth={7} opacity={0.55} />
  </>],
  // a bridge: crossing into an account
  [196, 6, () => <>
    <Path d="M-86 22q86-22 172 0" fill="none" stroke={c.water} strokeWidth={30} opacity={0.75} strokeLinecap="round" />
    <Path d="M-70 -14q70-46 140 0" fill="none" stroke={c.timber} strokeWidth={10} strokeLinecap="round" />
    <Path d="M-52 -26v24M-18 -36v24M18 -36v24M52 -26v24" stroke={c.timber} strokeWidth={5} />
  </>],
  // a post box
  [310, -10, () => <>
    {post(40, c.trunk)}
    <Path d="M-26 -40v-26a26 22 0 0 1 52 0v26z" fill={c.amber} />
    <Path d="M-14 -58h28" stroke={c.cream} strokeWidth={5} strokeLinecap="round" />
    <Path d="M24 -66v-24h18v12h-18" fill={c.lime} stroke={c.moss} strokeWidth={2} />
  </>],
  // a name stone
  [74, -6, () => <Path d="M-44 0v-44a44 30 0 0 1 88 0V0z" fill={c.sand} stroke={c.wood} strokeWidth={3} />],
  // a mast
  [68, -12, () => <>
    <Path d="M-20 0L0 -108L20 0M-13 -36h26M-8 -68h16" fill="none" stroke={c.iron} strokeWidth={4} strokeLinejoin="round" />
    <Circle cy={-112} r={6} fill={c.amber} />
  </>],
  // a signboard
  [312, -10, () => <>{post(72)}<Rect x={-30} y={-92} width={60} height={30} rx={5} fill={c.olive} /></>],
  // a locked gate
  [82, -8, () => <>
    <Path d="M-42 0v-64M42 0v-64" stroke={c.iron} strokeWidth={9} strokeLinecap="round" />
    <Path d="M-42 -20h84M-42 -44h84" stroke={c.iron} strokeWidth={5} />
    <Path d="M-9 -44v-10a9 9 0 0 1 18 0v10" fill="none" stroke={c.amber} strokeWidth={4} />
    <Rect x={-14} y={-46} width={28} height={22} rx={6} fill={c.amber} />
  </>],
  // camp
  [92, -4, () => <>
    <Path d="M-58 0L-6 -82L46 0z" fill={c.amber} />
    <Path d="M-6 -82L10 0h-34z" fill={c.tentShade} />
    <Path d="M66 -2l18-8M66 -10l18 8" stroke={c.trunk} strokeWidth={5} strokeLinecap="round" />
    <Path d="M75 -10c-12-10 0-22 0-30c10 12 16 20 0 30z" fill={c.flame} />
  </>],
  // a cairn
  [316, -8, () => <Path d="M-20 0q4-18 20-18t20 18zM-13 -16q2-14 13-14t13 14zM-7 -29q1-10 7-10t7 10z" fill={c.sand} stroke={c.wood} strokeWidth={2} />],
];

export function Landmark({ step }: { step: number }) {
  const [x, dy, draw] = LANDMARKS[step];
  return <G transform={`translate(${step * W + x} ${PY[step] + dy})`}>{draw()}</G>;
}

// Colours of the drawn first-run journey (features/journey). The journey is a picture of its own: it does not follow the
// app's light and dark mode, but the person can walk it by day or by night (features/journey/look.ts).
// Its action colour is always the light theme's amber with black text.
import { lightBrandAccent } from "@/theme/brand-accent";

/** The six skin tones emoji come in, default first (features/profile/stickers.ts SKIN_TONES). */
export const SKIN_SWATCHES = ["#ffcc4d", "#f7dece", "#f3d2a2", "#d5ab88", "#af7e57", "#5a3d2e"] as const;

export const journey = {
  amber: lightBrandAccent.brandAmber,
  amberPressed: lightBrandAccent.brandAmberPressed,
  onAmber: lightBrandAccent.onAmber,
  nightInk: "#faf7ef",
  dayInk: "#2a3611",
  cream: "#faf7ef",
  olive: "#384717",
  sand: "#d9cfa9",
  wood: "#8a7440",
  leafDark: "#4d5e20",
  leaf: "#6b7f26",
  leafNight: "#5d7126",
  leafDay: "#8aa32e",
  autumn: "#d9771c",
  trunk: "#5a4a22",
  frontHill: "#25300d",
  shadow: "#161b08",
  doorLight: "#ffc46b",
  moss: "#566b23",
  lantern: "#f6c453",
  water: "#7fb8b0",
  timber: "#8a5a26",
  lime: "#bed742",
  iron: "#56601f",
  tentShade: "#7d3d06",
  flame: "#f6b23c",
  paper: "#ffffff",
  nightPanel: "rgba(14,22,8,0.86)",
  dayPanel: "rgba(250,247,239,0.9)",
  /** Links to the legal pages, on the panels above. */
  dayLink: "#0050f4",
  nightLink: "#8ab8ff",
  paperInk: "#1c2408",
  rock: "#a9a27f",
  rockShine: "#d9d3b0",
  flagLight: "#f4a340",
  coinMtn: "#f4c430",
  coinAirtel: "#d4402f",
  hint: "#716e58",
  /** The outline of a box to type in or choose from, on paper. */
  edge: "#8a8568",
  error: "#a32718",
  nightMountain: "#0c1206",
  dayMountain: "#7f9440",
} as const;

/** [top of sky, horizon, strength of the orange glow], one per step. */
type Skies = readonly (readonly [string, string, number])[];

/** By night: the glow on the horizon grows as the path climbs towards camp. */
export const NIGHT_SKIES: Skies = [
  ["#0e1608", "#2a3611", 0.34], ["#0f1809", "#2b3811", 0.38], ["#111a0a", "#2d3a12", 0.42], ["#121c0a", "#303d12", 0.48],
  ["#141f0b", "#333f12", 0.54], ["#16220b", "#374212", 0.6], ["#18250c", "#3b4512", 0.68],
  ["#19260c", "#3c4612", 0.7], ["#1a270d", "#3d4713", 0.72], ["#1b280d", "#3e4813", 0.72], ["#1c290e", "#3f4913", 0.74],
  ["#1d2a0e", "#414a14", 0.76], ["#1e2b0f", "#434c14", 0.8], ["#1f2c0f", "#454e15", 0.86], ["#202d10", "#475016", 0.9],
];

/** By day: a pale morning that warms into a golden afternoon at camp. */
export const DAY_SKIES: Skies = [
  ["#eaf1d8", "#f6e6bf", 0.3], ["#e7f0d4", "#f6e3b8", 0.32], ["#e4efd0", "#f6e1b4", 0.34], ["#e1eecd", "#f7dfb0", 0.36],
  ["#dfeecb", "#f7deae", 0.38], ["#dcedcb", "#f7ddac", 0.4], ["#e6efc6", "#f8dcaa", 0.44],
  ["#f8e9bd", "#f8d9a4", 0.62], ["#f4efc6", "#f8dcaa", 0.52], ["#e8f0c6", "#f7dfae", 0.46], ["#dcedcb", "#f7dcaa", 0.46],
  ["#d3eacf", "#f7d9a4", 0.52], ["#e4edbf", "#f6d49c", 0.6], ["#f7e3a8", "#f5c98c", 0.7], ["#f9d794", "#f4bd7c", 0.78],
];

/** Sign-in, sign-up and security-code screens: the same scene as the journey, night or day. */
export const authScenes = {
  night: {
    sky: "#10180d",
    ink: journey.nightInk,
    soft: "#d6dacb",
    link: "#e3eeb0",
    field: "#1a2414",
    fieldBorder: "#6b7a58",
    fieldText: journey.nightInk,
    hint: "#a3a89a",
    hillFar: "#2e3b14",
    hillNear: "#3d4d1a",
    onHill: journey.nightInk,
    star: "#8a9178",
  },
  day: {
    sky: "#eaf1d8",
    ink: journey.dayInk,
    soft: "#3d4a1c",
    link: journey.olive,
    field: journey.paper,
    fieldBorder: "#8a8568",
    fieldText: journey.paperInk,
    hint: "#6b6a58",
    hillFar: "#a6b95a",
    hillNear: "#7f9440",
    // Dark by day: cream on this green is only 3:1.
    onHill: journey.paperInk,
    star: "transparent",
  },
} as const;

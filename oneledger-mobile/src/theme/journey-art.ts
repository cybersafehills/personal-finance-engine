// Colours of the drawn first-run journey (features/journey). The journey is a picture of its own: it looks the same in light and dark mode.
// Its action colour is always the light theme's amber with black text.
import { lightBrandAccent } from "@/theme/brand-accent";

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
  paperInk: "#1c2408",
  rock: "#a9a27f",
  rockShine: "#d9d3b0",
  flagLight: "#f4a340",
  coinMtn: "#f4c430",
  coinAirtel: "#d4402f",
  hint: "#8d8a72",
  error: "#a32718",
  nightMountain: "#0c1206",
  dayMountain: "#7f9440",
} as const;

/** [top of sky, horizon, strength of the orange glow] */
export const SKIES: readonly (readonly [string, string, number])[] = [
  ["#0e1608", "#2a3611", 0.34], ["#0f1809", "#2b3811", 0.38], ["#111a0a", "#2d3a12", 0.42], ["#121c0a", "#303d12", 0.48],
  ["#141f0b", "#333f12", 0.54], ["#16220b", "#374212", 0.6], ["#18250c", "#3b4512", 0.68],
  ["#f8e9bd", "#f8d9a4", 0.62], ["#f4efc6", "#f8dcaa", 0.52], ["#e8f0c6", "#f7dfae", 0.46], ["#dcedcb", "#f7dcaa", 0.46],
  ["#d3eacf", "#f7d9a4", 0.52], ["#e4edbf", "#f6d49c", 0.6], ["#f7e3a8", "#f5c98c", 0.7], ["#f9d794", "#f4bd7c", 0.78],
];


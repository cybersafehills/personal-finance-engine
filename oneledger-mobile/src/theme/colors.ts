import { lightBrandAccent, darkBrandAccent } from "./brand-accent";

// The two palettes. Every token exists in both (the `Palette` type makes a missing
// or extra key a compile error), and tests check contrast for the pairs that carry
// text. Naming is by ROLE, not by hue, so a token can change colour per theme:
//
//   textPrimary / Secondary / Muted   text and icons on `surface` or `background`
//   accent                            interactive text, icons, links and small fills
//   accentSolid / *Solid              a strong fill that carries white content (`onSolid`)
//   moneyPositive / attention / danger  text-and-icon colours for meaning on a surface
//   *Bg                               a quiet tint behind that meaning

// Creative surfaces intentionally retain their art direction in both themes.
const creativeColors = {
  // The budget ring sits on the green balance card in both themes, so these never flip.
  budgetRingOk: "#8ff0b8",
  budgetRingWatch: "#ffd75e",
  budgetRingOver: "#ffd2c6",
  iconMoneyStart: "#075c54",
  iconMoneyEnd: "#118568",
  iconLearningStart: "#99400c",
  iconLearningEnd: "#c87717",
  iconCommunicationStart: "#a52357",
  iconCommunicationEnd: "#cf4770",
  iconNeutralStart: "#303640",
  iconNeutralEnd: "#596575",
  creativePearl: "#e4ddff",
  creativeLilac: "#9b8ee2",
  creativeEdgeLight: "#a99ae8",
  creativeEdgeDark: "#51418a",
  creativeGoldLight: "#fff0b6",
  creativeGold: "#efc272",
  creativeGoldDark: "#b87b33",
  creativeShadow: "#000000",
  creativeScreen: "#443875",
  creativeSpeaker: "#c8bdec",
  creativeSignal: "#e9e3ff",
  creativeHandle: "#a69bd2",
  creativePaper: "#f5f0ff",
  creativeSpine: "#8372bd",
  creativePrint: "#7965af",
  creativeCoinEdge: "#ba8844",
  creativeCoinRim: "#fff0bc",
  creativeBankInk: "#6a579c",
  partnerConnectivityStart: "#35256c",
  partnerConnectivityEnd: "#14142e",
  partnerLearningStart: "#07564f",
  partnerLearningEnd: "#102c32",
  partnerBankingStart: "#652641",
  partnerBankingEnd: "#251627",
  partnerOnMuted: "#f0edf9",
} as const;

export const lightColors = {
  ...lightBrandAccent,
  ...creativeColors,
  // Steady's warm cream is the page ground; cards stay white on top of it.
  background: "#faf7ef",
  /** The launch splash and lock screen: must match expo-splash-screen's backgroundColor in app.json. */
  launchBackground: "#ffffff",
  guideScrim: "#151a38",
  surface: "#ffffff",
  borderSubtle: "#e2dfd0",
  borderStrong: "#c9c6b4",
  /** The outline of a box to type in or choose from: visible against the page and the box (3:1). */
  fieldBorder: "#87857a",
  /** Hint text in an empty box: clearly lighter than anything typed, still readable (4.5:1). */
  placeholder: "#6f6f78",

  textPrimary: "#18181b",
  textSecondary: "#34343b",
  textMuted: "#484850",

  moneyPositive: "#067a4d",
  moneyPositiveBg: "#e9f7f0",
  moneyPositiveSolid: "#067a4d",
  moneyPositiveSolidPressed: "#045b39",
  moneyNegative: "#18181b",
  attention: "#92620a",
  attentionBg: "#fdf3d9",
  needsMapBg: "#fdf1f0",
  needsMapBorder: "#ecd0cd",
  /** A solid red badge/disc that carries white content. */
  notificationBadge: "#c0392b",
  /** Red text and icons on a surface (destructive actions). */
  danger: "#c0392b",
  // The orange "Request payment" accent in the Pay sheet (the green twin is moneyPositive).
  moneyRequest: "#c2610c",
  moneyRequestBg: "#fdf0e2",
  moneyRequestSolid: "#c2610c",
  // eKash brand colours (from its official logo): the teal "e" and the navy wordmark.
  ekash: "#1a95a1",
  ekashSolid: "#1a95a1",
  ekashNavy: "#0e3d63",
  ekashBg: "#e5f4f5",
  lifetimeBadgeBg: "#f5c518",
  lifetimeBadgeText: "#1a1a1a",

  /** Interactive text, icons, links, selected borders. */
  accent: "#384717",
  accentBg: "#eaf0d0",
  navSelectedBg: "#eaf0d0",
  navSelectedInk: "#384717",
  navIconStart: "#384717",
  navIconEnd: "#5a7020",
  homeGradientStart: "#24471f",
  homeGradientEnd: "#325a2c",
  /** The balance card (white text across the whole gradient) and the Pay button. */
  heroStart: "#24471f",
  heroEnd: "#1b3617",
  payStart: lightBrandAccent.brandAmber,
  payEnd: lightBrandAccent.brandAmber,
  /** Money in / money out bars on Home. */
  barIn: "#52691f",
  barOut: "#0b7f7a",
  chartIncome: "#52691f",
  chartExpense: "#2b7fc0",
  chartFood: "#f7ad66",
  chartOther: "#e1e6f0",
  /** An olive fill (primary button, balance card, selected chip) that carries `onSolid`. */
  accentSolid: "#384717",
  accentSolidPressed: "#2a3611",
  /** White content on any `*Solid` fill, the accent fill or the red badge, in every theme. */
  onSolid: "#ffffff",

  // Plan screen "colour rooms": each plan tints the page; its ink reads on that tint, both ways round.
  planPersonalRoom: "#fbe7da",
  planPersonalInk: "#92451a",
  planVipRoom: "#eaf0cf",
  planVipInk: "#44610f",
  planBusinessRoom: "#ece2f6",
  planBusinessInk: "#66448e",

  brandNavy: "#07143a",
  brandBlue: "#0050f4",

  // The Steady identity colours, for brand surfaces only. Not UI, money,
  // success or warning colours. (brandNavy/brandBlue are the previous
  // identity, no longer used here.)
  brandOlive: "#384717",
  brandLime: "#bed742",
  brandCream: "#faf7ef",
  // Logo letters in the Black + lime identity: ink on light, paper on dark.
  brandInk: "#111111",
  brandPaper: "#ffffff",
} as const;

export type ColorToken = keyof typeof lightColors;
export type Palette = { readonly [K in ColorToken]: string };

export const darkColors: Palette = {
  ...darkBrandAccent,
  ...creativeColors,
  background: "#0d0e11",
  /** The launch splash and lock screen: must match expo-splash-screen's dark backgroundColor in app.json. */
  launchBackground: "#0d0e11",
  guideScrim: "#000000",
  surface: "#16181d",
  borderSubtle: "#26282f",
  borderStrong: "#3b3e48",
  fieldBorder: "#6a6e7c",
  placeholder: "#7d818e",

  textPrimary: "#f3f4f6",
  textSecondary: "#d1d3db",
  textMuted: "#b1b4bf",

  moneyPositive: "#3dd68c",
  moneyPositiveBg: "#0f2c20",
  moneyPositiveSolid: "#0f7a50",
  moneyPositiveSolidPressed: "#0b6140",
  moneyNegative: "#f3f4f6",
  attention: "#e8b64c",
  attentionBg: "#2b2210",
  needsMapBg: "#2a1715",
  needsMapBorder: "#4d2b27",
  notificationBadge: "#d4402f",
  danger: "#f2796b",
  moneyRequest: "#f39a4a",
  moneyRequestBg: "#2e1f10",
  moneyRequestSolid: "#b85a0c",
  ekash: "#3bbac6",
  ekashSolid: "#12808b",
  ekashNavy: "#a8e0ea",
  ekashBg: "#0f2c30",
  lifetimeBadgeBg: "#f5c518",
  lifetimeBadgeText: "#1a1a1a",

  accent: "#bed742",
  accentBg: "#262f12",
  navSelectedBg: "#2b3515",
  navSelectedInk: "#d8ea7e",
  navIconStart: "#e4f29c",
  navIconEnd: "#bed742",
  homeGradientStart: "#24471f",
  homeGradientEnd: "#3f7536",
  /** The balance card (white text across the whole gradient) and the Pay button. */
  heroStart: "#24471f",
  heroEnd: "#325a2c",
  payStart: darkBrandAccent.brandAmber,
  payEnd: darkBrandAccent.brandAmber,
  /** Money in / money out bars on Home. */
  barIn: "#bed742",
  barOut: "#47d0c4",
  chartIncome: "#a9c23a",
  chartExpense: "#5fb0ee",
  chartFood: "#f7ad66",
  chartOther: "#586277",
  accentSolid: "#566b23",
  accentSolidPressed: "#46571c",
  onSolid: "#ffffff",

  planPersonalRoom: "#2a1b12",
  planPersonalInk: "#f0a878",
  planVipRoom: "#1c2310",
  planVipInk: "#bed742",
  planBusinessRoom: "#211a2e",
  planBusinessInk: "#c9b0ee",

  brandNavy: "#07143a",
  brandBlue: "#0050f4",

  // The Steady identity colours, for brand surfaces only. Not UI, money,
  // success or warning colours. (brandNavy/brandBlue are the previous
  // identity, no longer used here.)
  brandOlive: "#384717",
  brandLime: "#bed742",
  brandCream: "#faf7ef",
  // Logo letters in the Black + lime identity: ink on light, paper on dark.
  brandInk: "#111111",
  brandPaper: "#ffffff",
};

export const lightPalette: Palette = lightColors;

// Minimal mode (docs/app-experiences/09_MINIMAL_MODE.md): the same tokens, quieter.
// A plain white (or near-black) page with no cream, neutral greys, and a black main
// button in light. Everything not listed here is the Classic value, so every screen
// still works. Applied only while Minimal is in effect (features/app-experience/MinimalTheme).
/**
 * Minimal mode is black and white: every brand tint (olive accent, menu icon tiles,
 * hero and icon gradients, the tracking orange) becomes ink on a neutral fill. Two
 * colours stay: the orange Pay button (payStart/payEnd) and the meaning colours
 * (money in and out, attention, danger, the notification badge).
 */
function monochrome(ink: string, soft: string, softInk: string, strong: string, strongPressed: string, onInk: string) {
  const tile = { Bg: soft, Ink: ink };
  return {
    accent: ink,
    accentBg: soft,
    navSelectedBg: soft,
    navSelectedInk: ink,
    navIconStart: ink,
    navIconEnd: ink,
    accentSolid: strong,
    accentSolidPressed: strongPressed,
    homeGradientStart: strong,
    homeGradientEnd: strong,
    heroStart: strong,
    heroEnd: strong,
    brandAmber: ink,
    brandAmberPressed: softInk,
    onAmber: onInk,
    goalProgress: ink,
    insightBg: soft,
    insightInk: ink,
    iconMoneyStart: strong, iconMoneyEnd: strong,
    iconLearningStart: strong, iconLearningEnd: strong,
    iconCommunicationStart: strong, iconCommunicationEnd: strong,
    iconNeutralStart: strong, iconNeutralEnd: strong,
    menuMuted: softInk,
    menuText: ink,
    menuMoneyBg: tile.Bg, menuMoneyInk: tile.Ink,
    menuPreferenceBg: tile.Bg, menuPreferenceInk: tile.Ink,
    menuPeopleBg: tile.Bg, menuPeopleInk: tile.Ink,
    menuWarmBg: tile.Bg, menuWarmInk: tile.Ink,
    menuNeutralBg: tile.Bg, menuNeutralInk: tile.Ink,
  };
}

export const minimalLightColors: Palette = {
  ...lightColors,
  ...monochrome("#111111", "#f1f1ee", "#2e2e2e", "#111111", "#333333", "#ffffff"),
  background: "#ffffff",
  surface: "#ffffff",
  borderSubtle: "#ebebe7",
  borderStrong: "#d4d4ce",
  fieldBorder: "#868686",
  textPrimary: "#111111",
  textSecondary: "#2e2e2e",
  textMuted: "#5f5f5f",
  menuCanvas: "#f4f4f1",
  menuSeparator: "#ebebe7",
  navSelectedBg: "#f4f4f1",
};

export const minimalDarkColors: Palette = {
  ...darkColors,
  ...monochrome("#f2f2f2", "#26262a", "#d4d4d8", "#3a3a3e", "#4a4a4f", "#111111"),
  /** Lighter end, so grey brand icons still read on the dark surface. */
  homeGradientEnd: "#6b6b70",
  background: "#0b0b0c",
  surface: "#161618",
  borderSubtle: "#232326",
  borderStrong: "#3a3a3e",
  fieldBorder: "#6e6e74",
  textPrimary: "#f2f2f2",
  textSecondary: "#d4d4d8",
  textMuted: "#a1a1a6",
  menuCanvas: "#0b0b0c",
  menuSeparator: "#232326",
  navSelectedBg: "#2a2a2e",
};

/** One stable object, so styles built per palette are cached once. */
export const MINIMAL_PALETTES = { light: minimalLightColors, dark: minimalDarkColors } as const;

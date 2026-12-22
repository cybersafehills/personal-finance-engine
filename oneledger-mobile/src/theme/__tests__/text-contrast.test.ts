import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";

import { darkColors, lightColors, minimalDarkColors, minimalLightColors, type ColorToken, type Palette } from "../colors";
import { contrastRatio } from "../contrast";
import { authScenes, DAY_SKIES, journey, NIGHT_SKIES } from "../journey-art";

const palettes: Record<string, Palette> = { light: lightColors, dark: darkColors, minimalLight: minimalLightColors, minimalDark: minimalDarkColors };

// Every pair of tokens the screens put text on. Small text needs 4.5:1 (WCAG AA).
const TEXT: [text: ColorToken, on: ColorToken[]][] = [
  ["textPrimary", ["surface", "background", "menuCanvas", "accentBg", "navSelectedBg", "needsMapBg", "attentionBg"]],
  ["textSecondary", ["surface", "background", "menuCanvas", "accentBg", "navSelectedBg", "needsMapBg", "attentionBg"]],
  ["textMuted", ["surface", "background", "menuCanvas", "accentBg", "needsMapBg", "attentionBg"]],
  ["placeholder", ["surface", "background"]],
  ["accent", ["surface", "background", "accentBg", "menuCanvas"]],
  ["attention", ["surface", "background", "attentionBg"]],
  ["danger", ["surface", "background"]],
  ["moneyPositive", ["surface", "background", "moneyPositiveBg"]],
  ["insightInk", ["insightBg", "moneyRequestBg"]],
  ["ekashNavy", ["ekashBg"]],
  ["onAmber", ["brandAmber", "brandAmberPressed"]],
  ["onSolid", ["accentSolid", "accentSolidPressed", "moneyPositiveSolid", "notificationBadge", "heroStart", "heroEnd", "homeGradientStart", "homeGradientEnd"]],
  ["background", ["textPrimary"]],
  ["lifetimeBadgeText", ["lifetimeBadgeBg"]],
];

describe.each(Object.entries(palettes))("%s palette", (_name, p) => {
  it.each(TEXT)("%s is readable on everything it is written on (4.5:1)", (text, grounds) => {
    const faint = grounds.filter((on) => contrastRatio(p[text], p[on]) < 4.5).map((on) => `${on} ${contrastRatio(p[text], p[on]).toFixed(2)}`);
    expect(faint).toEqual([]);
  });

  it("outlines every box to type in clearly (3:1)", () => {
    for (const on of [p.surface, p.background]) expect(contrastRatio(p.fieldBorder, on)).toBeGreaterThanOrEqual(3);
  });
});

describe("the drawn first-run and sign-in scenes", () => {
  it("writes on paper in readable inks, inside boxes that can be seen", () => {
    for (const ink of [journey.paperInk, journey.hint, journey.amberPressed, journey.error]) expect(contrastRatio(ink, journey.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(journey.edge, journey.paper)).toBeGreaterThanOrEqual(3);
  });

  it.each(Object.entries(authScenes))("%s sign-in: text, hints and box outlines", (_name, s) => {
    for (const ink of [s.ink, s.soft, s.link]) expect(contrastRatio(ink, s.sky)).toBeGreaterThanOrEqual(4.5);
    for (const ink of [s.fieldText, s.hint]) expect(contrastRatio(ink, s.field)).toBeGreaterThanOrEqual(4.5);
    for (const beside of [s.field, s.sky]) expect(contrastRatio(s.fieldBorder, beside)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(s.onHill, s.hillNear)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the day's ink readable on every day sky", () => {
    for (const [top, horizon] of DAY_SKIES) for (const sky of [top, horizon]) expect(contrastRatio(journey.dayInk, sky)).toBeGreaterThanOrEqual(4.5);
    for (const [top] of NIGHT_SKIES) expect(contrastRatio(journey.nightInk, top)).toBeGreaterThanOrEqual(4.5);
  });
});

// Brand and picture colours are for fills, icons and lines. As small text they are too faint in light mode.
it("nothing writes text in a brand or outline colour", () => {
  const SRC = join(__dirname, "..", "..");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === "__tests__" || name === "test" ? [] : files(path);
      return name.endsWith(".tsx") ? [path] : [];
    });
  const asText = /<Text\b[^>]*?\bcolor="(?:moneyRequest|ekash|brandAmber|goalProgress|borderStrong|fieldBorder)"|[{,]\s*color: (?:c|colors)\.(?:moneyRequest|ekash|brandAmber|goalProgress|borderStrong|fieldBorder|amber)\b/;
  expect(files(SRC).filter((f) => asText.test(readFileSync(f, "utf8"))).map((f) => f.replace(SRC, ""))).toEqual([]);
});

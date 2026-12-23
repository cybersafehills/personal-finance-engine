import { act, render, screen } from "@testing-library/react-native";
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { AccessibilityInfo, Platform, StyleSheet } from "react-native";

import { MINIMAL_GLASS_TINT, MinimalDock } from "@/components/shell/MinimalDock";
import { MotionTabBar } from "@/components/shell/MotionTabBar";
import { withAlpha } from "@/theme/alpha";
import { MINIMAL_PALETTES } from "@/theme/colors";
import { MinimalPaletteScope, ThemeProvider, useTheme } from "@/theme/ThemeProvider";

import { GLASS_TINT, GlassSurface } from "../GlassSurface";
import { resetReduceTransparencyForTests } from "../useReduceTransparency";

jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), usePathname: () => "/" }));
jest.mock("react-native-reanimated", () => jest.requireActual("react-native-reanimated/mock"));
jest.mock("react-native-safe-area-context", () => ({ ...jest.requireActual("react-native-safe-area-context/jest/mock").default }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, getSync: () => null, set: async () => {} } }));

const glassPhone = (view: boolean, api = view) => {
  jest.mocked(isLiquidGlassAvailable).mockReturnValue(view);
  jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(api);
};
let announce: (value: boolean) => void = () => {};
const remove = jest.fn();
let asked: jest.SpyInstance;
const reduceTransparency = (value: boolean) => asked.mockResolvedValue(value);
const system = Platform.OS;

const seen = jest.fn();
const themeSurface = (): string => seen.mock.lastCall?.[0];
function Probe() {
  const { surface } = useTheme().colors;
  seen(surface);
  return <GlassSurface radius={22} solid={{ backgroundColor: surface }} />;
}
const node = (id = "glass-surface") => screen.getByTestId(id, { includeHiddenElements: true });
const drawn = (id?: string) => node(id).props.glassEffectStyle ? "glass" : "solid";

beforeEach(() => {
  resetReduceTransparencyForTests();
  remove.mockClear();
  asked = jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockImplementation(((event: string, listener: (value: boolean) => void) => {
    if (event === "reduceTransparencyChanged") announce = listener;
    return { remove };
  }) as unknown as typeof AccessibilityInfo.addEventListener);
});
afterEach(() => {
  glassPhone(false);
  Platform.OS = system;
  jest.restoreAllMocks();
});

it("stays solid where the phone has no glass, and does not ask about transparency", async () => {
  await render(<Probe />);
  expect(drawn()).toBe("solid");
  expect(node()).toHaveStyle({ backgroundColor: themeSurface(), borderRadius: 22 });
  expect(asked).not.toHaveBeenCalled();
});

it.each([[true, false], [false, true]])("needs both checks: components %s, API %s", async (view, api) => {
  glassPhone(view, api);
  await render(<Probe />);
  expect(drawn()).toBe("solid");
});

it("stays solid on Android, and when asking the module fails", async () => {
  glassPhone(true);
  Platform.OS = "android";
  const tree = await render(<Probe />);
  expect(drawn()).toBe("solid");
  await tree.unmount();
  Platform.OS = "ios";
  jest.mocked(isLiquidGlassAvailable).mockImplementation(() => { throw new Error("no native module"); });
  await render(<Probe />);
  expect(drawn()).toBe("solid");
});

it("draws tinted glass in the app's own light or dark, not the phone's", async () => {
  glassPhone(true);
  const tree = await render(<ThemeProvider initialPreference="dark"><Probe /></ThemeProvider>);
  expect(drawn()).toBe("glass");
  expect(node().props).toMatchObject({ colorScheme: "dark", tintColor: withAlpha(themeSurface(), GLASS_TINT.dark), pointerEvents: "none" });
  await tree.unmount();
  await render(<ThemeProvider initialPreference="light"><MinimalPaletteScope active><Probe /></MinimalPaletteScope></ThemeProvider>);
  expect(node().props).toMatchObject({ colorScheme: "light", tintColor: withAlpha(themeSurface(), GLASS_TINT.light) });
});

it("follows Reduce Transparency at launch and while open, and stops listening", async () => {
  glassPhone(true);
  reduceTransparency(true);
  const tree = await render(<Probe />);
  expect(drawn()).toBe("solid");
  await act(async () => announce(false));
  expect(drawn()).toBe("glass");
  await act(async () => announce(true));
  expect(drawn()).toBe("solid");
  await tree.unmount();
  expect(remove).toHaveBeenCalled();
});

it("puts the dock's surface behind the same tabs, glass or solid", async () => {
  const tabs = () => screen.getAllByRole("tab").map((tab) => [tab.props.accessibilityLabel, tab.props.accessibilityState?.selected]);
  const tree = await render(<MotionTabBar />);
  expect(drawn("dock-surface")).toBe("solid");
  expect(StyleSheet.flatten(node("dock-surface").props.style)).toMatchObject({ borderWidth: StyleSheet.hairlineWidth, boxShadow: "0 4px 16px rgba(0, 0, 0, 0.10)" });
  const solid = tabs();
  await tree.unmount();
  glassPhone(true);
  await render(<MotionTabBar />);
  expect(drawn("dock-surface")).toBe("glass");
  expect(tabs()).toEqual(solid);
  expect(solid).toEqual([["Home", true], ["Transactions", false], ["Plan", false], ["More", false]]);
});

it.each(["light", "dark"] as const)("puts Minimal's bar on the same glass in %s, tinted for its grey labels, and keeps the raised grey pill without glass", async (scheme) => {
  const palette = MINIMAL_PALETTES[scheme];
  const bar = <ThemeProvider initialPreference={scheme}><MinimalPaletteScope active><MinimalDock /></MinimalPaletteScope></ThemeProvider>;
  const tabs = () => screen.getAllByRole("tab").map((tab) => [tab.props.accessibilityLabel, tab.props.accessibilityState?.selected]);
  const tree = await render(bar);
  expect(drawn("dock-surface")).toBe("solid");
  expect(node("dock-surface")).toHaveStyle({ backgroundColor: palette.navSelectedBg, borderColor: palette.borderStrong, borderWidth: 1, borderRadius: 22 });
  const solid = tabs();
  await tree.unmount();
  glassPhone(true);
  await render(bar);
  expect(node("dock-surface").props).toMatchObject({ glassEffectStyle: "regular", colorScheme: scheme, tintColor: withAlpha(palette.surface, MINIMAL_GLASS_TINT[scheme]), pointerEvents: "none" });
  // Only light needs a ring: white glass on a white page has no edge.
  const ring = StyleSheet.flatten(node("dock-surface").props.style).boxShadow;
  if (scheme === "light") expect(ring).toContain(palette.borderStrong);
  else expect(ring).toBeUndefined();
  expect(tabs()).toEqual(solid);
  expect(solid).toEqual([["Home", true], ["Activity", false], ["More", false]]);
});

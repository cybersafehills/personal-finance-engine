import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { MinimalDock } from "@/components/shell/MinimalDock";
import { MinimalPaletteScope, ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { lightColors, minimalDarkColors, minimalLightColors } from "@/theme/colors";

jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), usePathname: () => "/" }));

function Ground() {
  const { colors } = useTheme();
  return <Text testID="ground">{colors.background}</Text>;
}

it("Minimal's palette applies only inside an active scope, and keeps the light/dark choice", async () => {
  await render(<ThemeProvider initialPreference="light"><Ground /></ThemeProvider>);
  expect(screen.getByTestId("ground").props.children).toBe(lightColors.background);
  await render(<ThemeProvider initialPreference="light"><MinimalPaletteScope active={false}><Ground /></MinimalPaletteScope></ThemeProvider>);
  expect(screen.getByTestId("ground").props.children).toBe(lightColors.background);
  await render(<ThemeProvider initialPreference="light"><MinimalPaletteScope active><Ground /></MinimalPaletteScope></ThemeProvider>);
  expect(screen.getByTestId("ground").props.children).toBe(minimalLightColors.background);
  await render(<ThemeProvider initialPreference="dark"><MinimalPaletteScope active><Ground /></MinimalPaletteScope></ThemeProvider>);
  expect(screen.getByTestId("ground").props.children).toBe(minimalDarkColors.background);
});

it("the Minimal bar has exactly Home, Activity and More (Pay floats above it), and Activity is the transactions list", async () => {
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}><MinimalDock /></SafeAreaProvider>);
  expect(screen.getAllByRole("tab").map((t) => t.props.accessibilityLabel)).toEqual(["Home", "Activity", "More"]);
  expect(screen.getByRole("tab", { name: "Home" }).props.accessibilityState).toMatchObject({ selected: true });
  fireEvent.press(screen.getByRole("tab", { name: "Activity" }));
  expect(router.navigate).toHaveBeenCalledWith("/transactions");
});

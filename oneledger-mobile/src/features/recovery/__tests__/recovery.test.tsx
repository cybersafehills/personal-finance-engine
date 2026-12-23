import { act, fireEvent, screen } from "@testing-library/react-native";
import { router, Stack } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import * as rootLayout from "@/app/_layout";
import { setLocale } from "@/i18n";

import { installFatalRecovery, resetFatalForTests } from "../fatal";
import { FatalErrors } from "../Recovery";

jest.mock("expo-font", () => ({ useFonts: () => [true, null] }));
jest.mock("@/offline/OfflineProvider", () => ({ OfflineProvider: () => null }));
jest.mock("@/offline/FirstSync", () => ({ FirstSync: () => null }));

// The app's own root settings around small stand-in pages, drawn by the real router.
const SECRET = "Jane 84,500 RWF";
let mockBroken = false;
const logged = jest.fn();
const original = ErrorUtils.getGlobalHandler();
let consoleError: jest.SpyInstance;

function Layout() {
  return <><FatalErrors /><Text>Header</Text><Stack /></>;
}
function Page() {
  if (mockBroken) throw new Error(SECRET);
  return <Text>Page works</Text>;
}
function open(initialUrl: string) {
  return renderRouter({
    _layout: { default: Layout, ErrorBoundary: rootLayout.ErrorBoundary, unstable_settings: rootLayout.unstable_settings },
    index: () => <Text>Home</Text>,
    page: Page,
  }, { initialUrl });
}

beforeEach(() => {
  mockBroken = false;
  logged.mockReset();
  resetFatalForTests();
  ErrorUtils.setGlobalHandler(logged);
  // React reports every caught error to the console.
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  consoleError.mockRestore();
  ErrorUtils.setGlobalHandler(original);
});

it("shows a way back when a page fails, and never the error's own words", async () => {
  mockBroken = true;
  await open("/page");
  expect(screen.getByRole("header", { name: "Something went wrong" })).toBeTruthy();
  expect(screen.queryByText(new RegExp(SECRET))).toBeNull();
  // The rest of the app stays.
  expect(screen.getByText("Header")).toBeTruthy();
  mockBroken = false;
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(screen.getByText("Page works")).toBeTruthy();
});

it("goes Home from a page that keeps failing", async () => {
  mockBroken = true;
  await open("/page");
  await fireEvent.press(screen.getByRole("button", { name: "Go to Home" }));
  expect(screen.getByText("Home")).toBeTruthy();
  expect(router.canGoBack()).toBe(false);
});

it("is in French", async () => {
  await act(async () => { await setLocale("fr"); });
  mockBroken = true;
  await open("/page");
  expect(screen.getByText("Un problème est survenu")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
});

it("recovers from an error outside React, which would close a store build", async () => {
  installFatalRecovery(false);
  await open("/page");
  await act(async () => { ErrorUtils.getGlobalHandler()(new Error(SECRET), true); });
  expect(screen.getByText("Something went wrong")).toBeTruthy();
  expect(screen.queryByText("Header")).toBeNull();
  // Logged, but not as fatal: that is what closes the app. A second one while the page is up is only logged too.
  await act(async () => { ErrorUtils.getGlobalHandler()(new Error("again"), true); });
  expect(logged.mock.calls.map(([, fatal]) => fatal)).toEqual([false, false]);
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  // The app starts afresh.
  expect(screen.getByText("Home")).toBeTruthy();
});

it("leaves errors before the app has opened, and warnings, to the phone", () => {
  installFatalRecovery(false);
  const error = new Error("early");
  ErrorUtils.getGlobalHandler()(error, true);
  ErrorUtils.getGlobalHandler()(error, false);
  expect(logged.mock.calls).toEqual([[error, true], [error, false]]);
});

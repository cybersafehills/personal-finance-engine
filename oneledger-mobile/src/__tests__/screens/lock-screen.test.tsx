import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { Alert, StyleSheet } from "react-native";

import { LockScreen } from "@/features/lock/LockScreen";
import { ThemeProvider } from "@/theme/ThemeProvider";

import appJson from "../../../app.json";

const mockUnlock = jest.fn();
const mockSignOut = jest.fn();
let mockAvailable = true;

jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ unlock: () => mockUnlock(), available: mockAvailable }) }));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ signOut: () => mockSignOut() }) }));

beforeEach(() => [mockUnlock, mockSignOut].forEach((m) => m.mockReset()));

describe("Lock screen", () => {
  it("asks the device to unlock as soon as it appears, once", async () => {
    mockUnlock.mockResolvedValue(true);
    const view = await render(<LockScreen mode="locked" />);
    await waitFor(() => expect(mockUnlock).toHaveBeenCalledTimes(1));
    await view.rerender(<LockScreen mode="locked" />);
    expect(mockUnlock).toHaveBeenCalledTimes(1);
  });

  it("says it is locked, then offers a retry when the check fails", async () => {
    mockUnlock.mockResolvedValue(false);
    await render(<LockScreen mode="locked" />);
    expect(await screen.findByText("Couldn't confirm it's you. Try again.")).toBeTruthy();

    mockUnlock.mockResolvedValue(true);
    await fireEvent.press(screen.getByText("Unlock"));
    await waitFor(() => expect(mockUnlock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText("Couldn't confirm it's you. Try again.")).toBeNull());
  });

  it("explains the way in when the phone has no passcode left", async () => {
    mockAvailable = false;
    mockUnlock.mockResolvedValue(false);
    await render(<LockScreen mode="locked" />);
    expect(await screen.findByText(/no passcode.*sign out and sign in with your password/)).toBeTruthy();
    expect(screen.getByText("Sign out")).toBeTruthy();
    mockAvailable = true;
  });

  it("lets the person sign out instead, after confirming", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockUnlock.mockResolvedValue(false);
    await render(<LockScreen mode="locked" />);
    await fireEvent.press(await screen.findByText("Sign out"));
    expect(mockSignOut).not.toHaveBeenCalled();

    const buttons = alert.mock.calls[0][2]!;
    buttons.find((b) => b.text === "Cancel")?.onPress?.();
    expect(mockSignOut).not.toHaveBeenCalled();
    buttons.find((b) => b.text === "Sign out")?.onPress?.();
    expect(mockSignOut).toHaveBeenCalled();
    alert.mockRestore();
  });

  it("covers the app in the app switcher with no controls and no prompt", async () => {
    await render(<LockScreen mode="cover" />);
    expect(screen.getByLabelText("OneLedger")).toBeTruthy();
    expect(screen.queryByText("Unlock")).toBeNull();
    expect(screen.queryByText("Sign out")).toBeNull();
    expect(mockUnlock).not.toHaveBeenCalled();
  });

  // The lock screen must look like the native launch splash, in the theme the person chose.
  type SplashConfig = { backgroundColor: string; dark: { backgroundColor: string } };
  const splashEntry = (appJson.expo.plugins as unknown[]).find(
    (p) => Array.isArray(p) && p[0] === "expo-splash-screen",
  ) as [string, SplashConfig];
  const splash = splashEntry[1];

  it.each([
    // The splash is black in light mode too, so the lock screen stays black with the white logo.
    ["light", splash.backgroundColor, require("../../../assets/brand/steady-horizontal-reverse.png")],
    ["dark", splash.dark.backgroundColor, require("../../../assets/brand/steady-horizontal-reverse.png")],
  ] as const)("in %s, matches the launch splash and shows the matching logo", async (theme, background, logo) => {
    mockUnlock.mockResolvedValue(false);
    await render(
      <ThemeProvider initialPreference={theme}>
        <LockScreen mode="locked" />
      </ThemeProvider>,
    );
    await screen.findByText("Couldn't confirm it's you. Try again.");

    const cover = StyleSheet.flatten(screen.getByTestId("lock-screen").props.style);
    expect(cover.backgroundColor.toLowerCase()).toBe(background.toLowerCase());
    expect(screen.getByLabelText("OneLedger").props.source).toEqual(logo);
  });
});

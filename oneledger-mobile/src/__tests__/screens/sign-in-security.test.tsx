import * as Linking from "expo-linking";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import SignInSecurity from "@/app/(app)/sign-in-security";
import { resetRouterMock } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1" }) }));
const mockApi = { loadSecurity: jest.fn(), startEnrollment: jest.fn(), finishEnrollment: jest.fn(), removeAuthenticator: jest.fn(), signOutOtherDevices: jest.fn() };
jest.mock("@/features/security/two-step", () => ({
  loadSecurity: () => mockApi.loadSecurity(),
  startEnrollment: (n: string) => mockApi.startEnrollment(n),
  finishEnrollment: (f: string, c: string) => mockApi.finishEnrollment(f, c),
  removeAuthenticator: (f: string) => mockApi.removeAuthenticator(f),
  signOutOtherDevices: () => mockApi.signOutOtherDevices(),
}));

const off = { email: "me@example.com", createdAt: "2026-01-05T08:00:00Z", lastSignInAt: null, authenticators: [] };
const on = { ...off, authenticators: [{ id: "f1", name: "My phone", addedAt: "2026-02-01T08:00:00Z" }] };

/** Presses the second (confirming) button of the last system dialog. */
async function confirm(alert: jest.SpyInstance) {
  await act(async () => { alert.mock.calls.at(-1)![2]![1].onPress!(); });
}

beforeEach(() => {
  resetRouterMock();
  jest.clearAllMocks();
  mockApi.loadSecurity.mockResolvedValue(off);
  mockApi.startEnrollment.mockResolvedValue({ ok: true, factorId: "n", uri: "otpauth://totp/x", secret: "SECRETKEY" });
  mockApi.finishEnrollment.mockResolvedValue({ ok: true });
  mockApi.removeAuthenticator.mockResolvedValue({ ok: true });
  mockApi.signOutOtherDevices.mockResolvedValue({ ok: true });
});

describe("Sign-in & security screen", () => {
  it("sets up an authenticator", async () => {
    await render(<SignInSecurity />);
    await fireEvent.press(await screen.findByRole("button", { name: "Add authenticator" }));
    expect(await screen.findByText("SECRETKEY")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open my authenticator app" }));
    expect(Linking.openURL).toHaveBeenCalledWith("otpauth://totp/x");
    await fireEvent.changeText(screen.getByLabelText("6-digit code"), "12");
    await fireEvent.press(screen.getByRole("button", { name: "Verify and turn on" }));
    expect(mockApi.finishEnrollment).not.toHaveBeenCalled();
    mockApi.loadSecurity.mockResolvedValue(on);
    await fireEvent.changeText(screen.getByLabelText("6-digit code"), "123456");
    await fireEvent.press(screen.getByRole("button", { name: "Verify and turn on" }));
    expect(mockApi.finishEnrollment).toHaveBeenCalledWith("n", "123456");
    expect(await screen.findByText("My phone")).toBeTruthy();
    expect(screen.queryByText("SECRETKEY")).toBeNull();
  });

  it("keeps the setup open after a wrong code, and removes it on cancel", async () => {
    mockApi.finishEnrollment.mockResolvedValue({ ok: false, message: "That code wasn't accepted." });
    await render(<SignInSecurity />);
    await fireEvent.press(await screen.findByRole("button", { name: "Add authenticator" }));
    await fireEvent.changeText(await screen.findByLabelText("6-digit code"), "000000");
    await fireEvent.press(screen.getByRole("button", { name: "Verify and turn on" }));
    expect(await screen.findByText("That code wasn't accepted.")).toBeTruthy();
    expect(screen.getByText("SECRETKEY")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancel setup" }));
    await waitFor(() => expect(mockApi.removeAuthenticator).toHaveBeenCalledWith("n"));
    expect(screen.queryByText("SECRETKEY")).toBeNull();
  });

  it("warns before turning two-step off and removes only on confirmation", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockApi.loadSecurity.mockResolvedValue(on);
    await render(<SignInSecurity />);
    await fireEvent.press(await screen.findByRole("button", { name: "Remove My phone" }));
    expect(alert.mock.calls[0][0]).toBe("Turn off two-step verification?");
    expect(mockApi.removeAuthenticator).not.toHaveBeenCalled();
    await confirm(alert);
    expect(mockApi.removeAuthenticator).toHaveBeenCalledWith("f1");
    alert.mockRestore();
  });

  it("signs out other devices only on confirmation", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await render(<SignInSecurity />);
    await fireEvent.press(await screen.findByRole("button", { name: "Sign out other devices" }));
    expect(mockApi.signOutOtherDevices).not.toHaveBeenCalled();
    await confirm(alert);
    expect(await screen.findByText(/up to an hour/)).toBeTruthy();
    alert.mockRestore();
  });

  it("shows nothing about two-step when it cannot be read", async () => {
    mockApi.loadSecurity.mockRejectedValueOnce(new Error("x"));
    await render(<SignInSecurity />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText(/^Off\./)).toBeNull();
  });
});

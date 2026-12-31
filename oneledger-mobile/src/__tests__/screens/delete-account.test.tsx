import * as Linking from "expo-linking";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, Platform } from "react-native";

import DeleteAccount from "@/app/(app)/delete-account";
import { resetRouterMock, router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://www.example.test" } }));
const mockApi = { fetchDeletion: jest.fn(), scheduleDeletion: jest.fn(), cancelDeletion: jest.fn(), fetchExport: jest.fn() };
jest.mock("@/features/account/api", () => ({
  fetchDeletion: () => mockApi.fetchDeletion(),
  scheduleDeletion: (reason: string) => mockApi.scheduleDeletion(reason),
  cancelDeletion: () => mockApi.cancelDeletion(),
  fetchExport: () => mockApi.fetchExport(),
}));
const mockSave = jest.fn();
jest.mock("@/features/account/save-export", () => ({ saveExport: (...args: unknown[]) => mockSave(...args) }));

const mockRemember = jest.fn();
jest.mock("@/features/auth/offline-data", () => ({ rememberDeletion: (...args: unknown[]) => mockRemember(...args) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1" }));
let mockPending = 0;
jest.mock("@/offline/offline-context", () => ({ useOffline: () => ({ summary: { pending: mockPending, inFlight: 0, retrying: 0, needsAttention: 0, conflicts: 0 } }) }));

const open = { ok: true, state: { enabled: true, scheduledFor: null } };
const scheduled = { ok: true, state: { enabled: true, scheduledFor: "2026-12-29T10:00:00Z" } };

beforeEach(() => {
  resetRouterMock();
  jest.clearAllMocks();
  mockPending = 0;
  mockApi.fetchDeletion.mockResolvedValue(open);
});

describe("Delete account screen", () => {
  it("sends an Android user back to the iPhone they subscribed on", async () => {
    const os = jest.replaceProperty(Platform, "OS", "android");
    await render(<DeleteAccount />);
    expect(await screen.findByText(/Cancel it on that iPhone/)).toBeTruthy();
    expect(screen.queryByText(/App Store/)).toBeNull();
    os.restore();
  });

  it("sends nothing until the second confirmation", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockApi.scheduleDeletion.mockResolvedValue(scheduled);
    await render(<DeleteAccount />);
    await fireEvent.changeText(await screen.findByLabelText("Reason (optional)"), "moving on");
    const hold = screen.getByRole("button", { name: "Schedule deletion" });
    // A tap, or letting go early, sends nothing and offers the dialog instead.
    await fireEvent.press(hold);
    await fireEvent(hold, "pressIn");
    await fireEvent(hold, "pressOut");
    expect(alert).not.toHaveBeenCalled();
    expect(mockApi.scheduleDeletion).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Confirm without holding" }));
    expect(mockApi.scheduleDeletion).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2]!;
    expect(buttons[0]).toMatchObject({ text: "Keep my account", style: "cancel" });
    await act(async () => { buttons[1].onPress!(); });
    expect(mockApi.scheduleDeletion).toHaveBeenCalledWith("moving on");
    expect(await screen.findByText("Deletion scheduled for 29 December 2026")).toBeTruthy();
    alert.mockRestore();
  });

  it.each([["only_owner", "Open Space & members", "/space-members"], ["sharing", "Open Account sharing", "/account-sharing"]])(
    "when deletion is blocked (%s), says what to do and opens the right page", async (blocker, label, route) => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      mockApi.scheduleDeletion.mockResolvedValue({ ok: false, reason: "rejected", blocker, message: "Steps" });
      await render(<DeleteAccount />);
      const hold = await screen.findByRole("button", { name: "Schedule deletion" });
      await fireEvent(hold, "pressIn");
      await fireEvent(hold, "pressOut");
      await fireEvent.press(screen.getByRole("button", { name: "Confirm without holding" }));
      await act(async () => { alert.mock.calls[0][2]![1].onPress!(); });
      expect(await screen.findByText("Steps")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: label }));
      expect(router.push).toHaveBeenCalledWith(route);
      alert.mockRestore();
    });

  it("says when entries are saved only on this phone", async () => {
    mockPending = 1;
    await render(<DeleteAccount />);
    expect(await screen.findByText(/^1 entry is saved only on this phone/)).toBeTruthy();
  });

  it("keeps the date on this phone, and forgets it when deletion is cancelled", async () => {
    mockApi.fetchDeletion.mockResolvedValue(scheduled);
    mockApi.cancelDeletion.mockResolvedValue(open);
    await render(<DeleteAccount />);
    const cancel = await screen.findByRole("button", { name: "Cancel deletion" });
    expect(mockRemember).toHaveBeenLastCalledWith("u1", "2026-12-29T10:00:00Z");
    await fireEvent.press(cancel);
    await waitFor(() => expect(mockRemember).toHaveBeenLastCalledWith("u1", null));
  });

  it("cancels a scheduled deletion", async () => {
    mockApi.fetchDeletion.mockResolvedValue(scheduled);
    mockApi.cancelDeletion.mockResolvedValue(open);
    await render(<DeleteAccount />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cancel deletion" }));
    expect(await screen.findByRole("button", { name: "Schedule deletion" })).toBeTruthy();
  });

  it("shows the server's reason and stays unscheduled", async () => {
    mockApi.fetchDeletion.mockResolvedValue(scheduled);
    mockApi.cancelDeletion.mockResolvedValue({ ok: false, reason: "rejected", message: "Could not cancel. Try again." });
    await render(<DeleteAccount />);
    await fireEvent.press(await screen.findByRole("button", { name: "Cancel deletion" }));
    expect(await screen.findByText("Could not cancel. Try again.")).toBeTruthy();
    expect(screen.getByText("Deletion scheduled for 29 December 2026")).toBeTruthy();
  });

  it("offers only the export while deletion is switched off", async () => {
    mockApi.fetchDeletion.mockResolvedValue({ ok: true, state: { enabled: false, scheduledFor: null } });
    await render(<DeleteAccount />);
    expect(await screen.findByRole("button", { name: "Export my data" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Schedule deletion" })).toBeNull();
  });

  it("offers the website when the server does not have the page yet", async () => {
    mockApi.fetchDeletion.mockResolvedValue({ ok: false, reason: "not_ready", message: "This isn't available in the app yet." });
    await render(<DeleteAccount />);
    await fireEvent.press(await screen.findByRole("button", { name: "Continue on the website" }));
    expect(Linking.openURL).toHaveBeenCalledWith("https://www.example.test/settings/privacy/data");
  });

  it("retries after a failed load and never guesses the state", async () => {
    mockApi.fetchDeletion.mockResolvedValueOnce({ ok: false, reason: "network", message: "Couldn't reach OneLedger." });
    await render(<DeleteAccount />);
    expect(screen.queryByRole("button", { name: "Schedule deletion" })).toBeNull();
    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Schedule deletion" })).toBeTruthy();
  });

  it("saves the export, and says nothing when the person backs out", async () => {
    mockApi.fetchExport.mockResolvedValue({ ok: true, filename: "a.json", json: "{}" });
    mockSave.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await render(<DeleteAccount />);
    const button = await screen.findByRole("button", { name: "Export my data" });
    await fireEvent.press(button);
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith("a.json", "{}"));
    expect(screen.queryByText(/export is ready/)).toBeNull();
    await fireEvent.press(button);
    expect(await screen.findByText(/export is ready/)).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });
});

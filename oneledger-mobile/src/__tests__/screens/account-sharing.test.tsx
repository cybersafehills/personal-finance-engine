import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import AccountSharing from "@/app/(app)/account-sharing";
import { resetRouterMock } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
let mockSpaces = [
  { id: "p", name: "Personal", kind: "personal", role: "owner" },
  { id: "h", name: "Home", kind: "household", role: "owner" },
  { id: "v", name: "Viewed", kind: "household", role: "viewer" },
];
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ spaces: mockSpaces, activeId: "p" }) }));
let mockFlagValue: unknown = { spaces: true };
jest.mock("@/features/more/flags-cache", () => ({ useMoreFlags: () => mockFlagValue }));
const mockApi = { loadSharedSources: jest.fn(), shareSource: jest.fn(), pauseSharing: jest.fn(), resumeSharing: jest.fn(), stopSharing: jest.fn(), makePrivate: jest.fn() };
jest.mock("@/features/sharing/sharing", () => ({
  MODE_LABELS: { share_transactions: "Transactions only", share_account: "Balance & transactions" },
  loadSharedSources: () => mockApi.loadSharedSources(),
  shareSource: (...a: unknown[]) => mockApi.shareSource(...a),
  pauseSharing: (...a: unknown[]) => mockApi.pauseSharing(...a),
  resumeSharing: (...a: unknown[]) => mockApi.resumeSharing(...a),
  stopSharing: (...a: unknown[]) => mockApi.stopSharing(...a),
  makePrivate: (...a: unknown[]) => mockApi.makePrivate(...a),
}));

const privateSource = { id: "s1", name: "MoMo", provider: "mtn_momo", currency: "RWF", maskedIdentifier: null, ceiling: "personal_only", links: [] };
const sharedSource = { ...privateSource, ceiling: "share_account", links: [{ workspaceId: "h", workspaceName: "Home", mode: "share_account", paused: true, isDefault: false }] };

beforeEach(() => {
  resetRouterMock();
  jest.clearAllMocks();
  mockFlagValue = { spaces: true };
  mockApi.loadSharedSources.mockResolvedValue([privateSource]);
  for (const key of ["shareSource", "pauseSharing", "resumeSharing", "stopSharing", "makePrivate"] as const) mockApi[key].mockResolvedValue({ ok: true });
});

describe("Account sharing screen", () => {
  it("shares starting from the narrowest choice, with households you can share into", async () => {
    await render(<AccountSharing />);
    await fireEvent.press(await screen.findByRole("button", { name: "Share MoMo with a household" }));
    expect(screen.queryByText("Viewed")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Share with Home" }));
    await waitFor(() => expect(mockApi.shareSource).toHaveBeenCalledWith("s1", "h", "share_transactions", false));
  });

  it("asks before resuming, stopping or making private", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockApi.loadSharedSources.mockResolvedValue([sharedSource]);
    await render(<AccountSharing />);
    for (const [name, fn] of [["Resume sharing MoMo with Home", "resumeSharing"], ["Stop sharing MoMo with Home", "stopSharing"], ["Make MoMo private", "makePrivate"]] as const) {
      await fireEvent.press(await screen.findByRole("button", { name }));
      expect(mockApi[fn]).not.toHaveBeenCalled();
      await act(async () => { alert.mock.calls.at(-1)![2]![1].onPress!(); });
      expect(mockApi[fn]).toHaveBeenCalledTimes(1);
    }
    alert.mockRestore();
  });

  it("only lets sharing be reduced when it is switched off", async () => {
    mockFlagValue = { spaces: false };
    mockApi.loadSharedSources.mockResolvedValue([sharedSource]);
    await render(<AccountSharing />);
    expect(await screen.findByRole("button", { name: "Stop sharing MoMo with Home" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resume sharing MoMo with Home" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Share MoMo with a household" })).toBeNull();
    expect(screen.getByRole("button", { name: "Make MoMo private" })).toBeTruthy();
  });

  it("reads the list again after a failed change", async () => {
    mockApi.shareSource.mockResolvedValue({ ok: false, message: "That Space is not active." });
    await render(<AccountSharing />);
    await fireEvent.press(await screen.findByRole("button", { name: "Share MoMo with a household" }));
    await fireEvent.press(screen.getByRole("button", { name: "Share with Home" }));
    expect(await screen.findByText("That Space is not active.")).toBeTruthy();
    expect(mockApi.loadSharedSources.mock.calls.length).toBeGreaterThan(1);
  });

  it("does not promise that Transactions only hides the balance", async () => {
    mockApi.loadSharedSources.mockResolvedValue([{ ...sharedSource, ceiling: "share_transactions", links: [{ ...sharedSource.links[0], mode: "share_transactions" }] }, { ...privateSource, id: "s2", name: "Cash" }]);
    await render(<AccountSharing />);
    expect(await screen.findByText(/may not hide your balance from this household/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Share Cash with a household" }));
    expect(screen.getByText(/This may not hide the balance/)).toBeTruthy();
    expect(screen.queryByText(/not the account's balance/)).toBeNull();
  });

  it("never shows an account as private when loading failed", async () => {
    mockApi.loadSharedSources.mockRejectedValueOnce(new Error("x"));
    await render(<AccountSharing />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("Private")).toBeNull();
  });
});

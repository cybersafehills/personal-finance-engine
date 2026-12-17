import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import SyncDetails from "@/app/(app)/sync";
const mockEntries = jest.fn(), mockSync = jest.fn(), mockDiscard = jest.fn();
const mockDb = {};
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "test-space" }) }));
jest.mock("@/offline/runtime", () => ({ ...jest.requireActual("@/offline/runtime"), getOfflineRuntime: () => ({ db: mockDb }) }));
jest.mock("@/offline/outbox", () => ({ listOutboxEntries: () => mockEntries(), discardRejected: (...args: unknown[]) => mockDiscard(...args), resolveConflict: async () => {} }));
jest.mock("@/features/capture/capture", () => ({ captureSupported: false, getCaptureHealth: async () => null }));
const mockOffline = { status: { kind: "pending", label: "1 to sync", detail: "Saved on this device." }, summary: { pending: 1, retrying: 0, inFlight: 0, needsAttention: 0, conflicts: 0 }, lastSyncedAt: null, available: true, syncNow: () => mockSync(), retryHeldOps: async () => {} };
jest.mock("@/offline/offline-context", () => ({ useOffline: () => mockOffline }));
beforeEach(() => { mockEntries.mockReset().mockResolvedValue([]); mockSync.mockReset().mockResolvedValue(undefined); mockDiscard.mockReset().mockResolvedValue(undefined); });

it("does not claim an unreadable queue is empty", async () => {
  mockEntries.mockRejectedValue(new Error("read failed"));
  await render(<SyncDetails />);
  expect(await screen.findByText("Couldn't load saved changes. This does not mean the queue is empty.")).toBeTruthy();
  expect(screen.queryByText("Nothing waiting")).toBeNull();
  mockEntries.mockResolvedValue([]);
  await fireEvent.press(screen.getByRole("button", { name: "Reload saved changes" }));
  expect(await screen.findByText("Nothing waiting")).toBeTruthy();
});
it("reports an action failure and releases the busy state for another attempt", async () => {
  mockSync.mockRejectedValueOnce(new Error("sync failed"));
  await render(<SyncDetails />);
  await fireEvent.press(screen.getByRole("button", { name: "Sync now" }));
  expect(await screen.findByText(/Couldn't finish this sync action/)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Sync now" }));
  expect(mockSync).toHaveBeenCalledTimes(2);
});
it("requires a deliberate confirmation before discarding an unsent change", async () => {
  mockEntries.mockResolvedValue([{ opId: "op-1", opType: "create_manual_transaction", state: "rejected", direction: "out", amountRwf: 1000, counterparty: null, lastError: "invalid_amount", conflict: null }]);
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  try {
    await render(<SyncDetails />);
    const hold = await screen.findByRole("button", { name: "Discard this entry" });
    await fireEvent(hold, "pressIn");
    await fireEvent(hold, "pressOut");
    expect(mockDiscard).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Confirm without holding" }));
    expect(mockDiscard).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2] ?? [];
    await act(async () => { await buttons.find(b => b.style === "destructive")?.onPress?.(); });
    await waitFor(() => expect(mockDiscard).toHaveBeenCalledWith(mockDb, "op-1"));
  } finally { alert.mockRestore(); }
});

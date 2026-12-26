import { act, render, screen } from "@testing-library/react-native";

import { CHIP_DELAY_MS, SyncStatusChip } from "../SyncStatusChip";

const mockStatus = { kind: "syncing", label: "Syncing", detail: "" };
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("../offline-context", () => ({ useOffline: () => ({ status: { ...mockStatus } }) }));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

it("shows a sync only once it has lasted a while", async () => {
  mockStatus.kind = "syncing"; mockStatus.label = "Syncing";
  const view = await render(<SyncStatusChip />);
  await pass(CHIP_DELAY_MS - 100);
  expect(screen.queryByText("Syncing")).toBeNull();
  await pass(100);
  expect(screen.getByText("Syncing")).toBeTruthy();
  mockStatus.kind = "synced";
  await view.rerender(<SyncStatusChip />);
  expect(screen.queryByText("Syncing")).toBeNull();
});

it("shows at once when the person has something to do", async () => {
  mockStatus.kind = "attention"; mockStatus.label = "Needs attention";
  await render(<SyncStatusChip />);
  expect(screen.getByText("Needs attention")).toBeTruthy();
});

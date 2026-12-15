import { act, render } from "@testing-library/react-native";
import { useEffect } from "react";

import { SETUP_READ_TIMEOUT_MS, SetupGateProvider, useSetupGate } from "../SetupGate";

const mockLoad = jest.fn();
jest.mock("../service", () => ({
  loadSetupState: (id: string) => mockLoad(id),
  needsSetup: (s: { step: string } | null) => !!s && s.step !== "completed",
}));
jest.mock("@/features/growth/apply", () => ({ applyDraftAfterSignIn: jest.fn(async () => undefined) }));

let gate: ReturnType<typeof useSetupGate>;
function Probe() {
  const g = useSetupGate();
  useEffect(() => { gate = g; });
  return null;
}

beforeEach(() => { mockLoad.mockReset(); jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

it("asks the questions when the profile says they are open", async () => {
  mockLoad.mockResolvedValue({ step: "profile" });
  await render(<SetupGateProvider userId="u1"><Probe /></SetupGateProvider>);
  await act(async () => { await jest.advanceTimersByTimeAsync(10); });
  expect(gate.loading).toBe(false);
  expect(gate.needed).toBe(true);
});

it("stops waiting and lets the person in when the profile read never answers", async () => {
  mockLoad.mockImplementation(() => new Promise(() => undefined));
  await render(<SetupGateProvider userId="u1"><Probe /></SetupGateProvider>);
  await act(async () => { await jest.advanceTimersByTimeAsync(100); });
  expect(gate.loading).toBe(true);
  await act(async () => { await jest.advanceTimersByTimeAsync(SETUP_READ_TIMEOUT_MS + 100); });
  expect(gate.loading).toBe(false);
  expect(gate.needed).toBe(false);
});

it("has nothing to load when signed out", async () => {
  await render(<SetupGateProvider userId={null}><Probe /></SetupGateProvider>);
  await act(async () => { await jest.advanceTimersByTimeAsync(10); });
  expect(gate.loading).toBe(false);
  expect(mockLoad).not.toHaveBeenCalled();
});

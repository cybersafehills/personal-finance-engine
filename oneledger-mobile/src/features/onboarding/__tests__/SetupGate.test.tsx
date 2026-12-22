import { act, render, screen } from "@testing-library/react-native";
import { AppState, Text, type AppStateStatus } from "react-native";

import { applyDraftAfterSignIn } from "@/features/growth/apply";
import { SetupGateProvider, useSetupGate } from "../SetupGate";
import { loadSetupState, type SetupState } from "../service";

jest.mock("@/features/growth/apply", () => ({ applyDraftAfterSignIn: jest.fn(async () => {}) }));
jest.mock("../service", () => ({
  loadSetupState: jest.fn(),
  needsSetup: (state: { step: string } | null) => !!state && state.step !== "completed",
}));

const mockLoad = loadSetupState as jest.Mock;
const mockApply = applyDraftAfterSignIn as jest.Mock;
const at = (step: SetupState["step"]) => ({ step }) as SetupState;

let gate: ReturnType<typeof useSetupGate>;
function Probe() {
  // eslint-disable-next-line react-hooks/globals -- the test reads the latest gate value
  gate = useSetupGate();
  return <Text>{gate.loading ? "loading" : gate.needed ? "setup" : "app"}</Text>;
}
const mount = () => render(<SetupGateProvider userId="user-1"><Probe /></SetupGateProvider>);
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

let foreground: ((state: AppStateStatus) => void) | undefined;
beforeEach(() => {
  jest.useFakeTimers();
  mockLoad.mockReset();
  mockApply.mockClear();
  foreground = undefined;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    foreground = listener as (state: AppStateStatus) => void;
    return { remove: () => { foreground = undefined; } } as never;
  });
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

it("still opens setup when the first read after sign-up fails", async () => {
  mockLoad.mockResolvedValueOnce(null).mockResolvedValue(at("profile"));
  await mount();
  await wait(0);
  expect(screen.getByText("loading")).toBeTruthy();
  await wait(1_000);
  expect(screen.getByText("setup")).toBeTruthy();
  expect(mockApply).toHaveBeenCalledWith(at("profile"), "user-1");
});

it("opens at once when started without a connection, and still opens setup once it can be read", async () => {
  mockLoad.mockResolvedValue(at("profile"));
  await render(<SetupGateProvider userId="user-1" offline><Probe /></SetupGateProvider>);
  await wait(0);
  expect(screen.getByText("app")).toBeTruthy();
  expect(mockLoad).not.toHaveBeenCalled();
  await wait(10_000);
  expect(screen.getByText("setup")).toBeTruthy();
});

it("still opens setup when only the read after saving the answers fails", async () => {
  mockLoad.mockResolvedValueOnce(at("profile")).mockResolvedValue(null);
  await mount();
  await wait(0);
  expect(screen.getByText("setup")).toBeTruthy();
});

it("lets the person in when reads keep failing, then opens setup once it can be read", async () => {
  mockLoad.mockResolvedValue(null);
  await mount();
  await wait(5_000);
  expect(screen.getByText("app")).toBeTruthy();
  mockLoad.mockResolvedValue(at("profile"));
  await wait(10_000);
  expect(screen.getByText("setup")).toBeTruthy();
  expect(mockApply).toHaveBeenLastCalledWith(at("profile"), "user-1");
});

it("checks again when the app comes back, and stops once the answer is known", async () => {
  mockLoad.mockResolvedValue(null);
  await mount();
  await wait(200_000);
  const tries = mockLoad.mock.calls.length;
  await wait(600_000);
  expect(mockLoad).toHaveBeenCalledTimes(tries);
  mockLoad.mockResolvedValue(at("completed"));
  await act(async () => { foreground?.("active"); await jest.advanceTimersByTimeAsync(0); });
  expect(screen.getByText("app")).toBeTruthy();
  expect(mockLoad).toHaveBeenCalledTimes(tries + 1);
  expect(foreground).toBeUndefined();
});

it("reads a finished account once and holds nobody up", async () => {
  mockLoad.mockResolvedValue(at("completed"));
  await mount();
  await wait(0);
  expect(screen.getByText("app")).toBeTruthy();
  await wait(600_000);
  expect(mockLoad).toHaveBeenCalledTimes(1);
});

it("never sends someone back to setup because the read after finishing failed", async () => {
  mockLoad.mockResolvedValue(at("setup"));
  await mount();
  await wait(0);
  expect(screen.getByText("setup")).toBeTruthy();
  mockLoad.mockResolvedValue(null);
  await act(async () => { const done = gate.refresh(); await jest.advanceTimersByTimeAsync(5_000); await done; });
  expect(screen.getByText("app")).toBeTruthy();
});

it("stops trying after sign-out", async () => {
  mockLoad.mockResolvedValue(null);
  const view = await mount();
  await wait(0);
  await view.unmount();
  const tries = mockLoad.mock.calls.length;
  await jest.advanceTimersByTimeAsync(600_000);
  expect(mockLoad).toHaveBeenCalledTimes(tries);
});

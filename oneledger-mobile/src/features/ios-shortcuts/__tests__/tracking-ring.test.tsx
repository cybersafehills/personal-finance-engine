import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";
import { router } from "@/test/router-mock";
import { useTrackingDevice } from "../IosStatusCard";
import { TrackingRing } from "../TrackingRing";

const mockId = jest.fn();
const mockDevice = jest.fn();
const mockDelivery = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockDone = jest.fn();
const mockCapture = jest.fn();
const mockEngine = { supported: false };
jest.mock("@/features/capture/capture", () => ({ get captureSupported() { return mockEngine.supported; }, getCaptureHealth: () => mockCapture() }));
jest.mock("../store", () => ({ ...jest.requireActual("../store"), loadIosDeviceCredentialId: () => mockId(), loadIosSetupDone: () => mockDone() }));
jest.mock("@/features/pairing/pairing", () => ({ getDeviceStatus: () => mockDevice(), getShortcutDeliveryStatus: () => mockDelivery() }));
beforeEach(() => { mockId.mockReset(); mockDevice.mockReset(); mockDone.mockReset(); mockDelivery.mockReset().mockResolvedValue(null); router.push.mockReset(); mockCapture.mockReset().mockResolvedValue(null); mockEngine.supported = false; });

it("reports read failures as unavailable without inviting the person to pair again", async () => {
  mockId.mockResolvedValue("device-id");
  mockDevice.mockRejectedValue(new Error("network unavailable"));
  const { result } = await renderHook(useTrackingDevice);
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.data).toBeNull();
});

it("uses real accepted messages to confirm setup, and refreshes evidence while focused", async () => {
  jest.useFakeTimers();
  try {
    mockId.mockResolvedValue("device-id");
    mockDevice.mockResolvedValue({ status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: new Date().toISOString() });
    mockDone.mockResolvedValue(null);
    mockDelivery.mockResolvedValue({ testAt: new Date().toISOString(), captureAt: null, rejection: null });
    const { result, unmount } = await renderHook(useTrackingDevice);
    await act(async () => { await jest.advanceTimersByTimeAsync(0); });
    expect(result.current.data?.finished).toBe(false);
    const captureAt = new Date().toISOString();
    mockDelivery.mockResolvedValue({ testAt: null, captureAt, rejection: null });
    await act(async () => { await jest.advanceTimersByTimeAsync(30_000); });
    expect(result.current.data?.finished).toBe(true);
    expect(result.current.data?.delivery?.captureAt).toBe(captureAt);
    await unmount();
  } finally { jest.useRealTimers(); }
});
it("invites an unconnected iPhone from Home, and disappears once set up", async () => {
  mockId.mockResolvedValue(null);
  const view = await render(<TrackingRing />);
  await fireEvent.press(await screen.findByRole("button", { name: "Set up Automatic Tracking" }));
  expect(router.push).toHaveBeenCalledWith("/shortcuts");
  await view.unmount();
  mockId.mockResolvedValue("device-id");
  mockDone.mockResolvedValue("device-id");
  mockDevice.mockResolvedValue({ status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: null });
  await render(<TrackingRing />);
  await Promise.resolve();
  expect(screen.queryByRole("button", { name: "Set up Automatic Tracking" })).toBeNull();
});
it("keeps inviting until the last step is done, even after the setup test was heard", async () => {
  mockId.mockResolvedValue("device-id");
  mockDone.mockResolvedValue(null);
  mockDevice.mockResolvedValue({ status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: new Date().toISOString() });
  await render(<TrackingRing />);
  expect(await screen.findByRole("button", { name: "Set up Automatic Tracking" })).toBeTruthy();
});

describe("on Android", () => {
  beforeEach(() => { mockEngine.supported = true; jest.replaceProperty(Platform, "OS", "android"); });
  afterEach(() => jest.restoreAllMocks());
  it("shows the same ring and opens the Android setup while the engine still needs something", async () => {
    mockCapture.mockResolvedValue({ state: "setup_required" });
    await render(<TrackingRing />);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up Automatic Tracking" }));
    expect(router.push).toHaveBeenCalledWith("/connect");
  });
  it.each(["permission_required", "reauthentication_required"])("keeps inviting while the engine reports %s", async (state) => {
    mockCapture.mockResolvedValue({ state });
    await render(<TrackingRing />);
    expect(await screen.findByRole("button", { name: "Set up Automatic Tracking" })).toBeTruthy();
  });
  it.each(["active", "degraded", "send_failed_permanent"])("is gone when nothing is left to set up (%s)", async (state) => {
    mockCapture.mockResolvedValue({ state });
    await render(<TrackingRing />);
    await waitFor(() => expect(mockCapture).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.queryByRole("button", { name: "Set up Automatic Tracking" })).toBeNull();
  });
  it("is not shown without the capture engine, and never asks for its health", async () => {
    mockEngine.supported = false;
    await render(<TrackingRing />);
    await Promise.resolve();
    expect(screen.queryByRole("button", { name: "Set up Automatic Tracking" })).toBeNull();
    expect(mockCapture).not.toHaveBeenCalled();
  });
});

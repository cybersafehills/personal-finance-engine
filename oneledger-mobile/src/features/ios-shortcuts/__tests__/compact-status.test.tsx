import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "@/test/router-mock";
import { IosStatusCard, TrackingHomeCard } from "../IosStatusCard";

const mockId = jest.fn();
const mockDevice = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockDone = jest.fn();
jest.mock("../store", () => ({ loadIosDeviceCredentialId: () => mockId(), loadIosSetupDone: () => mockDone() }));
jest.mock("@/features/pairing/pairing", () => ({ getDeviceStatus: () => mockDevice(), getShortcutDeliveryStatus: async () => null }));
beforeEach(() => { mockId.mockReset(); mockDevice.mockReset(); mockDone.mockReset(); router.push.mockReset(); });
it("takes an unpaired iPhone to the existing setup guide", async () => {
  mockId.mockResolvedValue(null);
  await render(<IosStatusCard />);
  await screen.findByText("Set up");
  await fireEvent.press(screen.getByRole("link", { name: "Automatic Tracking" }));
  expect(router.push).toHaveBeenCalledWith("/shortcuts");
  expect(mockDevice).not.toHaveBeenCalled();
});
it("keeps the connected device's real health status", async () => {
  mockId.mockResolvedValue("device-id");
  mockDone.mockResolvedValue("device-id");
  mockDevice.mockResolvedValue({ status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: new Date().toISOString() });
  await render(<IosStatusCard />);
  expect(await screen.findByText("On")).toBeTruthy();
  expect(screen.queryByText("Set up")).toBeNull();
});
it("does not mistake a failed status lookup for a new setup", async () => {
  mockId.mockRejectedValue(new Error("offline"));
  await render(<IosStatusCard />);
  expect(await screen.findByText("Check status")).toBeTruthy();
  expect(screen.queryByText("Set up")).toBeNull();
});
it("invites an unconnected iPhone from Home, and disappears once set up", async () => {
  mockId.mockResolvedValue(null);
  const view = await render(<TrackingHomeCard />);
  await fireEvent.press(await screen.findByText("Set up Automatic Tracking"));
  expect(router.push).toHaveBeenCalledWith("/shortcuts");
  await view.unmount();
  mockId.mockResolvedValue("device-id");
  mockDone.mockResolvedValue("device-id");
  mockDevice.mockResolvedValue({ status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: null });
  await render(<TrackingHomeCard />);
  await Promise.resolve();
  expect(screen.queryByText("Set up Automatic Tracking")).toBeNull();
});
it("does not call it on when only the setup test has run", async () => {
  mockId.mockResolvedValue("device-id");
  mockDone.mockResolvedValue(null);
  mockDevice.mockResolvedValue({ status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: new Date().toISOString() });
  await render(<IosStatusCard />);
  expect(await screen.findByText("Finish setup")).toBeTruthy();
  expect(screen.queryByText("On")).toBeNull();
});

import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "@/test/router-mock";
import { TrackingHomeCard } from "../IosStatusCard";

const mockId = jest.fn();
const mockDevice = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockDone = jest.fn();
jest.mock("../store", () => ({ loadIosDeviceCredentialId: () => mockId(), loadIosSetupDone: () => mockDone() }));
jest.mock("@/features/pairing/pairing", () => ({ getDeviceStatus: () => mockDevice(), getShortcutDeliveryStatus: async () => null }));
beforeEach(() => { mockId.mockReset(); mockDevice.mockReset(); mockDone.mockReset(); router.push.mockReset(); });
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
it("keeps inviting until the last step is done, even after the setup test was heard", async () => {
  mockId.mockResolvedValue("device-id");
  mockDone.mockResolvedValue(null);
  mockDevice.mockResolvedValue({ status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: new Date().toISOString() });
  await render(<TrackingHomeCard />);
  expect(await screen.findByText("Set up Automatic Tracking")).toBeTruthy();
});

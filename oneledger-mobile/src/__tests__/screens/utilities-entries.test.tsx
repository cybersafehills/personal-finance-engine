import { act, render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import More from "@/app/(app)/(tabs)/more";
import { NavigationChromeProvider } from "@/components/shell/NavigationChrome";
import { useNavigationChrome } from "@/components/shell/NavigationChromeContext";
import { notifyDataChanged } from "@/offline/runtime";
import { resetMoreFlagsCache } from "@/features/more/flags-cache";
import { setPayConfigCache } from "@/features/pay/config-cache";
import { resetRouterMock } from "@/test/router-mock";

// The ways in to Utilities, from the real app shell: hidden only once it is
// known that nothing can be paid and no number is saved.

const mockLoad = jest.fn();
const mockConfig = jest.fn();
jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), usePathname: () => "/more" }));
jest.mock("react-native-safe-area-context", () => ({ ...jest.requireActual("react-native-safe-area-context/jest/mock").default }));
jest.mock("@/features/utilities/api", () => ({ loadUtilities: () => mockLoad() }));
jest.mock("@/api/mobile-api", () => ({ fetchPayConfig: () => mockConfig(), fetchMoreFlags: async () => ({ ussdDirectory: true }) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1", email: "me@example.com" } }, signOut: jest.fn() }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1", active: null, spaces: [], setActive: () => {} }) }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => {} } }));
jest.mock("@/features/capture/capture", () => ({ captureSupported: true, getCaptureHealth: async () => ({ state: "active" }) }));
jest.mock("@/features/ios-shortcuts/IosStatusCard", () => ({ useTrackingDevice: () => ({ data: null, error: null, loading: true }) }));
jest.mock("@/features/referrals/actions", () => ({ loadReferrals: jest.fn() }));

const METER = { id: "m1", service: "buy_electricity", provider: "reg", name: "Home", number: "04123456789", usualAmount: null, isMain: true };
const Probe = () => <Text>{`offer:${JSON.stringify(useNavigationChrome().utilities)}`}</Text>;
const open = () => render(<NavigationChromeProvider><Probe /><More /></NavigationChromeProvider>);
const row = () => screen.queryByRole("link", { name: /^Paid Utilities/ });

beforeEach(() => {
  resetRouterMock();
  resetMoreFlagsCache();
  setPayConfigCache(null);
  mockConfig.mockReset().mockResolvedValue({ ok: true, pay: true, assistedPay: true, ussdDirectory: true });
  mockLoad.mockReset();
});

it("hides Paid Utilities when no code is live and nothing is saved, and brings it back once there is", async () => {
  mockLoad.mockResolvedValue({ codes: [], ids: [], names: {} });
  await open();
  expect(await screen.findByText('offer:{"any":false,"electricity":false}')).toBeTruthy();
  expect(await screen.findByRole("link", { name: /^USSD directory/ })).toBeTruthy();
  expect(row()).toBeNull();
  mockLoad.mockResolvedValue({ codes: [], ids: [METER], names: {} });
  await act(async () => notifyDataChanged());
  expect(await screen.findByText('offer:{"any":true,"electricity":true}')).toBeTruthy();
  expect(row()).toBeTruthy();
});

it.each([
  ["fails", () => Promise.reject(new Error("offline"))],
  ["is still loading", () => new Promise(() => undefined)],
])("keeps Paid Utilities when the check %s", async (_name, answer) => {
  mockLoad.mockImplementation(answer);
  await open();
  await waitFor(() => expect(mockLoad).toHaveBeenCalled());
  expect(await screen.findByRole("link", { name: /^USSD directory/ })).toBeTruthy();
  expect(row()).toBeTruthy();
});

it("keeps the last answer when a later check fails", async () => {
  mockLoad.mockResolvedValue({ codes: [], ids: [METER], names: {} });
  await open();
  await screen.findByText('offer:{"any":true,"electricity":true}');
  mockLoad.mockRejectedValue(new Error("offline"));
  await act(async () => notifyDataChanged());
  expect(row()).toBeTruthy();
});

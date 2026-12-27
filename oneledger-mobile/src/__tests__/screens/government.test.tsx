import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import Government from "@/app/(app)/government";
import { BUNDLED } from "@/features/app-content/bundled";
import { resetAppContentForTests } from "@/features/app-content/content";
import { NavigationChromeContext } from "@/components/shell/NavigationChromeContext";
import { resetRouterMock, router } from "@/test/router-mock";

const mockOpen = jest.fn();
const mockAccounts = jest.fn();
const mockRpc = jest.fn();
jest.mock("@/api/supabase", () => ({ supabase: { rpc: () => mockRpc() } }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: (url: string) => mockOpen(url) }));
jest.mock("@/features/pay/payment-accounts", () => ({ loadPayableAccounts: () => mockAccounts() }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1" }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1" }) }));

const show = () => render(
  <NavigationChromeContext.Provider value={{ payConfig: null, setCompact: () => {} } as never}><Government /></NavigationChromeContext.Provider>,
);
const button = (name: string) => screen.getByRole("button", { name });
const dialled = () => decodeURIComponent(mockOpen.mock.calls[0][0]);

beforeEach(() => {
  resetAppContentForTests();
  mockRpc.mockReset().mockRejectedValue(new TypeError("Network request failed"));
  resetRouterMock();
  mockOpen.mockReset().mockResolvedValue(true);
  mockAccounts.mockReset().mockResolvedValue([{ id: "a", name: "MTN MoMo", provider: "mtn_momo_rw" }]);
});

it("says OneLedger is not part of the government", async () => {
  await show();
  expect(screen.getByText(/not affiliated with the Government of Rwanda or Irembo/)).toBeTruthy();
});

it("opens the dialer with the bill's own code, then goes Home", async () => {
  await show();
  expect(button("Open the dialer")).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Bill number"), "88 0123 456 789");
  expect(screen.getByText("Your phone will dial *182*3*7*880123456789#")).toBeTruthy();
  await fireEvent.press(button("Open the dialer"));
  await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith("/"));
  expect(dialled()).toBe("tel:*182*3*7*880123456789#");
});

it("starts from Airtel for someone who pays with Airtel Money", async () => {
  mockAccounts.mockResolvedValue([{ id: "b", name: "Airtel", provider: "airtel_money_rw" }]);
  await show();
  await fireEvent.changeText(screen.getByLabelText("Bill number"), "880123456789");
  expect(await screen.findByText("Your phone will dial *182*4*5*1*880123456789#")).toBeTruthy();
});

it("explains an application number instead of dialling it", async () => {
  await show();
  await fireEvent.changeText(screen.getByLabelText("Bill number"), "B20123456789");
  expect(screen.getByText(/This is an application number/)).toBeTruthy();
  expect(button("Open the dialer")).toBeDisabled();
});

it("says so and stays when the dialer doesn't open", async () => {
  mockOpen.mockRejectedValue(new Error("no dialer"));
  await show();
  await fireEvent.changeText(screen.getByLabelText("Bill number"), "880123456789");
  await fireEvent.press(button("Open the dialer"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(router.dismissTo).not.toHaveBeenCalled();
});

it("finds a service and opens its menu or official site", async () => {
  await show();
  await fireEvent.changeText(screen.getByLabelText("Find a service"), "mutuelle");
  expect(screen.queryByText("Traffic fines")).toBeNull();
  await fireEvent.press(button("Mutuelle de Santé, Fee varies"));
  await fireEvent.press(button("Dial *909#"));
  expect(dialled()).toBe("tel:*909#");
  await fireEvent.press(button("Open the official website"));
  expect(mockOpen).toHaveBeenLastCalledWith(expect.stringContaining("https://new.irembo.gov.rw/"));
  await fireEvent.changeText(screen.getByLabelText("Find a service"), "zzz");
  expect(screen.getByText("No service found")).toBeTruthy();
});

it("shows what was published in the console as soon as it arrives", async () => {
  const service = { ...BUNDLED.services[0], name: { en: "Drone permit", fr: "Permis de drone" }, fee: 12000, group: "sky", checked_on: "2027-02-03" };
  mockRpc.mockResolvedValue({ data: { stamp: "s2", settings: { ...BUNDLED.settings, groups: [{ id: "sky", en: "Sky", fr: "Ciel" }], bill_starts: ["99"] }, services: [service] }, error: null });
  await show();
  await fireEvent.press(await screen.findByRole("button", { name: "Drone permit, 12,000 RWF" }));
  expect(screen.getByText("Sky")).toBeTruthy();
  expect(screen.getByText(/Checked on 3 February 2027/)).toBeTruthy();
  expect(screen.getByText(/starts with 99\./)).toBeTruthy();
  expect(screen.queryByText("Traffic fines")).toBeNull();
});

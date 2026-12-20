import { fireEvent, render, screen } from "@testing-library/react-native";

import { NavigationChromeContext, type NavigationChromeValue } from "@/components/shell/NavigationChromeContext";
import { matchPeople, MinimalPay, payTiles, typedReceiver } from "@/features/app-experience/MinimalPay";
import type { QuickContact } from "@/features/pay/quick-contacts";
import { router } from "expo-router";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockSpace: { id: string | null } = { id: "w1" };
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: mockSpace.id, active: null, spaces: [] }) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: null }), useSessionUserId: () => null }));
jest.mock("@/features/privacy/PrivacyProvider", () => ({ usePrivacy: () => ({ amountsHidden: false }) }));
const people: QuickContact[] = [
  { key: "p1", kind: "pay_person", name: "Aline Uwase", number: "078 123 4567", trusted: true },
  { key: "p2", kind: "pay_person", name: "Jean Bosco", number: "079 555 0000", trusted: false },
  { key: "c1", kind: "pay_merchant", name: "Saved code", number: "*182#", trusted: false, isCode: true },
];
jest.mock("@/features/pay/quick-contacts", () => ({ loadQuickContacts: async () => people }));
jest.mock("@/features/pay/activity", () => ({
  getPaymentActivity: async () => [
    { id: "i1", type: "pay_person", state: "awaiting_verification", amountMinor: 7000, currency: "RWF", recipient: "Aline Uwase", createdAt: "2026-12-19T08:00:00Z", verified: false, manuallyConfirmed: false },
    { id: "i2", type: "pay_person", state: "successful", amountMinor: 500, currency: "RWF", recipient: "Jean Bosco", createdAt: "2026-12-18T08:00:00Z", verified: true, manuallyConfirmed: false },
  ],
  paymentHint: () => "Person · Awaiting verification",
}));

jest.mock("@/features/transactions/queries", () => ({ getTransactions: jest.fn(async () => [{ id: "t1" }, { id: "t2" }]) }));
jest.mock("@/features/transactions/TransactionItem", () => {
  const { Text } = jest.requireActual("react-native");
  return { TransactionItem: ({ transaction }: { transaction: { id: string } }) => <Text>{`row ${transaction.id}`}</Text> };
});
jest.mock("@/features/transfer-photos/useSenderSlots", () => ({ useSenderSlots: () => new Map() }));

const config = { pay: true, assistedPay: true, ussdDirectory: true, scanToPay: true, trustedRecipients: true, paymentRequests: true, paySplits: false, appExperience: true };
const chrome = (over: Partial<NavigationChromeValue> = {}): NavigationChromeValue => ({ compact: false, home: false, onTabs: true, payOn: true, requestsOn: true, assistedOn: true, payConfig: config, configLoaded: true, keyboardHeight: 0, compactProgress: null, awayProgress: null, setCompact: () => {}, ...over });
const draw = (value: NavigationChromeValue) => render(<NavigationChromeContext.Provider value={value}><MinimalPay /></NavigationChromeContext.Provider>);

beforeEach(() => { jest.clearAllMocks(); mockSpace.id = "w1"; });

it("leads with recent people, someone new first, and what is still in progress; Pay covers search and Scan", async () => {
  await draw(chrome());
  expect(screen.queryByRole("button", { name: "Scan to pay" })).toBeNull();
  expect(screen.queryByLabelText("Search")).toBeNull();
  expect(screen.queryByRole("button", { name: "Request money" })).toBeNull();
  expect(screen.getByRole("button", { name: "Pay someone new" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Pay Aline Uwase" })).toBeTruthy();
  // Saved dial codes are not people.
  expect(screen.queryByRole("button", { name: "Pay Saved code" })).toBeNull();
  // Only the payment still waiting on the provider is "in progress".
  expect(await screen.findByText("In progress")).toBeTruthy();
  expect(screen.queryByText("Jean Bosco, Person · Awaiting verification")).toBeNull();
  // The tabs' top bar names the page; it isn't shown twice.
  expect(screen.queryByRole("header", { name: "Pay" })).toBeNull();
});

it("opens the keypad Pay screen on the person: the amount and Pay are the only steps left", async () => {
  await draw(chrome());
  fireEvent.press(await screen.findByRole("button", { name: "Pay Aline Uwase" }));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/pay-new", params: { type: "pay_person", contact: "p1" } });
});

it("keeps Scan to pay on Home when the keypad Pay screen is off", async () => {
  await draw(chrome({ assistedOn: false }));
  expect(screen.getAllByRole("button", { name: "Scan to pay" }).length).toBeGreaterThan(0);
});

it("offers a merchant code instead of scanning when scan to pay is off, and no Request when requests are off", async () => {
  await draw(chrome({ assistedOn: false, requestsOn: false, payConfig: { ...config, scanToPay: false } }));
  expect(screen.queryByRole("button", { name: "Scan to pay" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Request money" })).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Merchant code" }));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/pay-new", params: { type: "pay_merchant" } });
});

it("says plainly when Pay is not available", async () => {
  await draw(chrome({ payConfig: null }));
  expect(screen.getByText("Pay isn't available right now")).toBeTruthy();
});

describe("search", () => {
  it("matches names and numbers, ignoring spaces, and never saved codes", () => {
    expect(matchPeople(people, "aline").map((p) => p.key)).toEqual(["p1"]);
    expect(matchPeople(people, "0795550").map((p) => p.key)).toEqual(["p2"]);
    expect(matchPeople(people, "182")).toEqual([]);
    expect(matchPeople(people, "  ")).toEqual([]);
  });

  it("pays a typed phone number as a person and a short code as a merchant", () => {
    expect(typedReceiver("078 123 4567")).toEqual({ type: "pay_person", to: "0781234567" });
    expect(typedReceiver("204118")).toEqual({ type: "pay_merchant", to: "204118" });
    expect(typedReceiver("Aline")).toBeNull();
  });
});

it("shows at most four more ways to pay, favourites first, only what works here", () => {
  const all = payTiles(["government"], () => true).map((a) => a.id);
  expect(all[0]).toBe("government");
  expect(all).toHaveLength(4);
  expect(all).not.toContain("pay_person");
  expect(payTiles([], (a) => a.id !== "buy_electricity").map((a) => a.id)).not.toContain("buy_electricity");
});

it("shows the latest transactions under the offer, with a way to all of them", async () => {
  await draw(chrome());
  expect(await screen.findByText("row t1")).toBeTruthy();
  expect(screen.getByText("row t2")).toBeTruthy();
  fireEvent.press(screen.getByText("View all"));
  expect(router.navigate).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/transactions" }));
});

it("waits for the Space before saying anything about transactions", async () => {
  mockSpace.id = null;
  await draw(chrome());
  expect(screen.getByTestId("home-recent-skeleton")).toBeTruthy();
  expect(screen.queryByText("Couldn't refresh transactions.")).toBeNull();
  expect(screen.queryByText("No transactions yet")).toBeNull();
});

import { act, render, screen } from "@testing-library/react-native";

import PayNew from "@/app/(app)/pay-new";
import { setPayConfigCache } from "@/features/pay/config-cache";
import * as nav from "@/test/router-mock";

let mockMinimal = true;
const mockCreate = jest.fn();
const mockAccounts = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockHandoff = jest.fn();
const mockOpenUrl = jest.fn();
jest.mock("@/lib/device-store", () => { const m = new Map<string, string>(); return { deviceStore: { get: async (k: string) => m.get(k) ?? null, set: async (k: string, v: string) => { m.set(k, v); }, remove: async (k: string) => { m.delete(k); } } }; });
jest.mock("expo-linking", () => ({ openURL: (url: string) => mockOpenUrl(url) }));
jest.mock("@/api/mobile-api", () => ({ createPayIntent: (b: unknown) => mockCreate(b), recordPayHandoff: (id: string, body: unknown) => mockHandoff(id, body) }));
const mockSaved = jest.fn();
const mockRecent = jest.fn();
const mockSaveContact = jest.fn();
jest.mock("@/features/pay/recipients", () => ({
  ...jest.requireActual("@/features/pay/recipients"),
  createTrustedRecipient: (i: unknown) => mockSaveContact(i),
  getTrustedRecipients: () => mockSaved(),
  getRecentRecipients: () => mockRecent(),
}));
const mockPick = jest.fn();
jest.mock("@/features/pay/phone-contacts", () => ({ pickPhoneContact: (...a: unknown[]) => mockPick(...a) }));
const mockTemplate = jest.fn();
jest.mock("@/features/pay/activity", () => ({ getPaymentTemplate: (id: string) => mockTemplate(id) }));
const mockQuick = jest.fn();
const mockBanks = jest.fn();
jest.mock("@/features/pay/quick-contacts", () => ({ loadQuickContacts: () => mockQuick(), loadOwnBankContacts: () => mockBanks() }));
jest.mock("@/features/pay/payment-accounts", () => ({ loadPayableAccounts: () => mockAccounts() }));
jest.mock("@/features/app-experience/MinimalTheme", () => ({ ...jest.requireActual("@/features/app-experience/MinimalTheme"), useMinimalMode: () => mockMinimal }));


beforeEach(() => {
  mockMinimal = true;
  nav.resetRouterMock();
  setPayConfigCache({});
  mockQuick.mockReset().mockResolvedValue([]);
  mockBanks.mockReset().mockResolvedValue([]);
  mockAccounts.mockReset().mockResolvedValue([{ id: "acc1", name: "MTN MoMo" }]);
  mockSaved.mockReset().mockResolvedValue([]);
  mockRecent.mockReset().mockResolvedValue([]);
});

// The header belongs to the phone's navigator, not to the page: what one style puts there
// stays until something clears it. Build 5 showed Minimal's balance over the Classic page.
const HEADER = ["headerTitle", "headerLeft", "headerRight", "gestureEnabled"] as const;
const header = () => Object.fromEntries(HEADER.map((k) => [k, typeof nav.headerOptions[k] === "function" ? "drawn" : nav.headerOptions[k]]));
const CLASSIC = { headerTitle: undefined, headerLeft: undefined, headerRight: "drawn", gestureEnabled: undefined };
const WHO = { headerTitle: undefined, headerLeft: "drawn", headerRight: undefined, gestureEnabled: undefined };
const AMOUNT = { headerTitle: "drawn", headerLeft: "drawn", headerRight: undefined, gestureEnabled: false };

describe("the Pay page's header when the app style changes while it is open", () => {
  it("Minimal's amount step leaves nothing behind in Classic", async () => {
    nav.setParams({ type: "pay_person", to: "0781234567" });
    const view = await render(<PayNew />);
    await screen.findByLabelText(/^Amount/);
    expect(header()).toEqual(AMOUNT);
    mockMinimal = false;
    await view.rerender(<PayNew />);
    expect(header()).toEqual(CLASSIC);
    expect(screen.getByRole("header", { name: "Send money" })).toBeTruthy();
  });

  it("Minimal's first step leaves nothing behind in Classic", async () => {
    nav.setParams({ type: "pay_person" });
    const view = await render(<PayNew />);
    expect(header()).toEqual(WHO);
    mockMinimal = false;
    await view.rerender(<PayNew />);
    expect(header()).toEqual(CLASSIC);
  });

  it("Classic's More button is gone in Minimal, on either step", async () => {
    mockMinimal = false;
    nav.setParams({ type: "pay_person" });
    const view = await render(<PayNew />);
    expect(header()).toEqual(CLASSIC);
    mockMinimal = true;
    await view.rerender(<PayNew />);
    expect(header()).toEqual(WHO);
  });

  it("going back from the amount to who to pay clears the balance and lets the page be swiped away again", async () => {
    nav.setParams({ type: "pay_person", to: "0781234567" });
    await render(<PayNew />);
    await screen.findByLabelText(/^Amount/);
    expect(header()).toEqual(AMOUNT);
    const back = nav.headerOptions.headerLeft as () => { props: { onPress(): void } };
    await act(async () => back().props.onPress());
    expect(await screen.findByRole("header", { name: "Who are you paying?" })).toBeTruthy();
    expect(header()).toEqual(WHO);
  });
});

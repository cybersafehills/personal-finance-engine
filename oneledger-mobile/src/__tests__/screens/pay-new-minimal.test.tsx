import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import PayNew from "@/app/(app)/pay-new";
import { setPayConfigCache } from "@/features/pay/config-cache";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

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
jest.mock("@/features/app-experience/MinimalTheme", () => ({ ...jest.requireActual("@/features/app-experience/MinimalTheme"), useMinimalMode: () => true }));

const PAY = /^(Send|Pay)( [\d,]+ RWF)?$/;
const press = async (label: string) => fireEvent.press(screen.getByRole("button", { name: label }));
const dial = async (digits: string) => { for (const d of digits) await press(d); };

beforeEach(() => {
  resetRouterMock();
  setPayConfigCache({});
  mockCreate.mockReset().mockResolvedValue({ ok: true, intent: { id: "i1" }, existed: false });
  mockHandoff.mockReset().mockResolvedValue({ ok: false });
  mockQuick.mockReset().mockResolvedValue([]);
  mockBanks.mockReset().mockResolvedValue([]);
  mockAccounts.mockReset().mockResolvedValue([{ id: "acc1", name: "MTN MoMo" }]);
  mockSaved.mockReset().mockResolvedValue([]);
  mockRecent.mockReset().mockResolvedValue([]);
  mockTemplate.mockReset().mockResolvedValue(null);
  setParams({ type: "pay_person" });
});

describe("Minimal Pay: who to pay first, then the amount", () => {
  it("asks who you are paying, offers Scan and Contacts, and shows Next only once something is typed", async () => {
    setPayConfigCache({ scanToPay: true });
    await render(<PayNew />);
    expect(await screen.findByRole("header", { name: "Who are you paying?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Scan to pay. A QR code or a merchant poster" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Choose from my phone's contacts" })).toBeTruthy();
    expect(screen.getByLabelText("Receiver").props.keyboardType).toBe("phone-pad");
    expect(screen.queryByRole("button", { name: "1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "078 123 4567");
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("takes a bank account number as the receiver and says it is eKash to screen readers only", async () => {
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), "00040-01234567-89");
    expect(screen.getByLabelText("Receiver").props.accessibilityHint).toMatch(/eKash/);
    expect(screen.queryByText(/eKash/)).toBeNull();
  });

  it("shows no number-type chip or network logo for a phone number", async () => {
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), "078 123 4567");
    expect(screen.queryByText(/MTN number/)).toBeNull();
    expect(screen.queryByLabelText("MTN Rwanda")).toBeNull();
    expect(screen.getByLabelText("Receiver").props.accessibilityHint).toMatch(/MTN/);
  });

  it("goes receiver, amount on the keypad, then prepares the payment", async () => {
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), "078 123 4567");
    await press("Next");
    await dial("5000");
    expect(screen.getByLabelText("Amount, 5,000 RWF")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: 5000, recipientMsisdn: "250781234567", sourceAccountId: "acc1" })));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "i1" } });
  });

  it("picking a saved person goes straight to the amount; the chip goes back", async () => {
    mockQuick.mockResolvedValue([{ key: "p1", kind: "pay_person", name: "Mama Jeanne", number: "078 123 4567", trusted: true }]);
    await render(<PayNew />);
    await fireEvent.press(await screen.findByRole("button", { name: "Pay Mama Jeanne" }));
    expect(await screen.findByLabelText("Amount, none yet")).toBeTruthy();
    await press("To Mama Jeanne. Change");
    expect(await screen.findByLabelText("Receiver")).toBeTruthy();
  });

  it("lists their own bank account first, with its number filled in", async () => {
    mockBanks.mockResolvedValue([{ key: "bank:a1", kind: "pay_person", name: "Equity Bank", number: "4002111222", trusted: false, ownBank: true }]);
    await render(<PayNew />);
    await fireEvent.press(await screen.findByRole("button", { name: "Pay Equity Bank" }));
    expect(await screen.findByLabelText("Amount, none yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "To Equity Bank. Change" })).toBeTruthy();
  });

  it("opens on the amount when the receiver is already known", async () => {
    setParams({ type: "pay_person", to: "0781234567", name: "Alice" });
    await render(<PayNew />);
    expect(await screen.findByText("Alice")).toBeTruthy();
    await dial("1000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: 1000, recipientMsisdn: "250781234567" })));
  });
});

it("offers the quick amounts above Send, 1,500 among them", async () => {
  await render(<PayNew />);
  await fireEvent.changeText(await screen.findByLabelText("Receiver"), "0781234567");
  await press("Next");
  expect(await screen.findByTestId("amount-presets")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: /1,500/ }));
  expect(await screen.findByRole("button", { name: "Send 1,500 RWF" })).toBeTruthy();
});

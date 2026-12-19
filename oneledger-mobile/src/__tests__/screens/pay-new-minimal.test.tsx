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
jest.mock("@/features/pay/quick-contacts", () => ({ loadQuickContacts: () => mockQuick() }));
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
  mockAccounts.mockReset().mockResolvedValue([{ id: "acc1", name: "MTN MoMo" }]);
  mockSaved.mockReset().mockResolvedValue([]);
  mockRecent.mockReset().mockResolvedValue([]);
  mockTemplate.mockReset().mockResolvedValue(null);
  setParams({ type: "pay_person" });
});

describe("Minimal Pay: amount first, then the receiver", () => {
  it("asks only for the amount first; Next waits for one", async () => {
    await render(<PayNew />);
    expect(screen.queryByLabelText("Receiver")).toBeNull();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await dial("5000");
    expect(screen.getByLabelText("Amount, 5,000 RWF")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("keeps the confirmed amount while the receiver is dialled, then prepares the payment", async () => {
    await render(<PayNew />);
    await dial("5000");
    await press("Next");
    expect(await screen.findByLabelText("Receiver")).toBeTruthy();
    // A full number puts the pad away instead of moving it to the amount, which stays as confirmed.
    await dial("0781234567");
    expect(screen.queryByRole("button", { name: "1" })).toBeNull();
    expect(screen.getByRole("button", { name: "Amount 5,000 RWF. Change amount" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: 5000, recipientMsisdn: "250781234567", sourceAccountId: "acc1" })));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "i1" } });
  });

  it("goes back to the amount from the receiver step, keeping it", async () => {
    await render(<PayNew />);
    await dial("250");
    await press("Next");
    await press("Amount 250 RWF. Change amount");
    expect(screen.queryByLabelText("Receiver")).toBeNull();
    expect(screen.getByLabelText("Amount, 250 RWF")).toBeTruthy();
  });

  it("shows who is being paid on the amount step when the receiver is already known", async () => {
    setParams({ type: "pay_person", to: "0781234567", name: "Alice" });
    await render(<PayNew />);
    expect(await screen.findByText("Alice")).toBeTruthy();
    await dial("1000");
    await press("Next");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: 1000, recipientMsisdn: "250781234567" })));
  });
});

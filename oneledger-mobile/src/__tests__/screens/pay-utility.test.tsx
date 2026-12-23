import * as Linking from "expo-linking";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import PayUtility from "@/app/(app)/pay-utility";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

const mockCreate = jest.fn();
const mockHandoff = jest.fn();
const mockPhones = jest.fn();
const mockMeters = jest.fn();
const mockSaveMeter = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/api/mobile-api", () => ({
  createPayIntent: (body: unknown) => mockCreate(body),
  recordPayHandoff: (...a: unknown[]) => mockHandoff(...a),
}));
jest.mock("@/features/phone/api", () => ({ fetchPhones: () => mockPhones() }));
jest.mock("@/features/pay/meters", () => ({ fetchMeters: () => mockMeters(), saveMeter: (input: unknown) => mockSaveMeter(input) }));
jest.mock("@/features/pay/phone-contacts", () => ({ pickPhoneContact: jest.fn() }));
jest.mock("@/features/pay/payment-accounts", () => ({
  loadPayableAccounts: () => Promise.resolve([{ id: "acct-1", name: "MTN MoMo", provider: "mtn_momo" }]),
}));
jest.mock("@/features/pay/AccountPicker", () => ({ AccountPicker: () => null }));

const intent = { id: "intent-1", state: "draft", instruction: { ok: true, display: "*182#", telHref: "tel:*182%23" } };

beforeEach(() => {
  resetRouterMock();
  (Linking.openURL as jest.Mock).mockReset().mockResolvedValue(undefined);
  mockCreate.mockReset().mockResolvedValue({ ok: true, intent, existed: false });
  mockHandoff.mockReset().mockResolvedValue({ ok: true });
  mockPhones.mockReset().mockResolvedValue({ kind: "ok", enabled: true, phones: [{ id: "p1", msisdn: "250788000111", display: "078 800 0111", isPrimary: true }] });
  mockMeters.mockReset().mockResolvedValue([]);
  mockSaveMeter.mockReset().mockResolvedValue(true);
});

const pay = () => fireEvent.press(screen.getByRole("button", { name: /^Pay/ }));

describe("Buy airtime", () => {
  beforeEach(() => setParams({ type: "buy_airtime" }));

  it("buys for the dialing SIM and opens the dialer with the server's code", async () => {
    await render(<PayUtility />);
    expect(await screen.findByText("For the phone you dial from.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "500");
    await pay();
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith("tel:*182%23"));
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ paymentType: "buy_airtime", amountMinor: 500, recipientMsisdn: undefined, sourceAccountId: "acct-1" }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "intent-1" } });
  });

  it("reads a pasted 5.000 as 5,000 and never turns 12.50 into 1,250", async () => {
    await render(<PayUtility />);
    const field = await screen.findByLabelText("Amount (RWF)");
    await fireEvent.changeText(field, "12.50");
    expect(screen.queryByText(/1,250/)).toBeNull();
    await fireEvent.changeText(field, "5.000");
    expect(screen.getByText(/5,000 RWF/)).toBeTruthy();
  });

  it("needs a real number for someone else, and sends that one", async () => {
    await render(<PayUtility />);
    await fireEvent.press(await screen.findByRole("radio", { name: "Another number" }));
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "500");
    await pay();
    expect(await screen.findByText("Enter a Rwandan mobile number, like 078 812 3456.")).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Receiver's number"), "0789 123 456");
    await pay();
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ recipientMsisdn: "250789123456" })));
  });
});

describe("Buy electricity", () => {
  beforeEach(() => setParams({ type: "buy_electricity" }));

  it("uses the main meter without typing it", async () => {
    mockMeters.mockResolvedValue([{ id: "m1", name: "Home", meter: "04123456789", isDefault: true }]);
    await render(<PayUtility />);
    expect(await screen.findByText("Meter number: 04123456789")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await pay();
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ paymentType: "buy_electricity", meterNumber: "04123456789", recipientName: "Home" })));
    expect(mockSaveMeter).not.toHaveBeenCalled();
  });

  it("remembers a new meter, and a failed save doesn't stop the purchase", async () => {
    mockSaveMeter.mockResolvedValue(false);
    await render(<PayUtility />);
    await fireEvent.changeText(await screen.findByLabelText("Meter number"), "04999888777");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await pay();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "intent-1", meterNote: "The meter couldn't be saved." } }));
    expect(mockSaveMeter).toHaveBeenCalledWith({ meterNumber: "04999888777", name: undefined, makeDefault: false });
  });
});

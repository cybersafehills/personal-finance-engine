import * as Linking from "expo-linking";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import PayUtility from "@/app/(app)/pay-utility";
import Utilities from "@/app/(app)/utilities";
import { setPayConfigCache } from "@/features/pay/config-cache";
import type { SavedId } from "@/features/utilities/model";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

import type { UtilityCode } from "../../../../web/shared/utility-services";

const mockCreate = jest.fn();
const mockHandoff = jest.fn();
const mockAccounts = jest.fn();
const mockApi = {
  loadUtilities: jest.fn(),
  loadUtilityCodes: jest.fn(),
  loadUtilityIds: jest.fn(),
  addUtilityId: jest.fn(),
  editUtilityId: jest.fn(),
  removeUtilityId: jest.fn(),
  setUsualAmount: jest.fn(),
  makeMainMeter: jest.fn(),
};
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/api/mobile-api", () => ({
  createPayIntent: (body: unknown) => mockCreate(body),
  recordPayHandoff: (...a: unknown[]) => mockHandoff(...a),
  fetchPayConfig: jest.fn(),
}));
jest.mock("@/features/utilities/api", () => new Proxy({}, { get: (_t, k: keyof typeof mockApi) => (...a: unknown[]) => mockApi[k]?.(...a) }));
jest.mock("@/features/pay/payment-accounts", () => ({ loadPayableAccounts: () => mockAccounts() }));
jest.mock("@/features/ussd/queries", () => ({ recordDialerUsage: () => Promise.resolve() }));

const param = (key: string, kind: string) => ({ key, kind, required: true, format_regex: null, min_length: null, max_length: null });
// Made-up codes: no real one belongs in a test.
const WATER: UtilityCode = {
  id: "c-water", intent: "pay_water", state: "published", effective_to: null, ussd_template: "*999*{ref}*{amount}#",
  accepts_parameters: true, supported_networks: ["mtn"], provider: { slug: "wasac", display_name: "WASAC" },
  parameters: [param("ref", "billing_id"), param("amount", "amount")],
};
const HOME: SavedId = { id: "w-1", service: "pay_water", provider: "wasac", name: "Home", number: "1234567", usualAmount: null, isMain: false };
const MTN = { id: "acct-1", name: "MTN MoMo", provider: "mtn_momo" };
const AIRTEL = { id: "acct-2", name: "Airtel Money", provider: "airtel_money" };
const draft = (display: string) => ({ ok: true, existed: false, intent: { id: "intent-1", state: "draft", instruction: { ok: true, display, telHref: `tel:${display.replace("#", "%23")}` } } });

beforeEach(() => {
  resetRouterMock();
  setPayConfigCache({ servicePayments: true, ussdDirectory: true });
  (Linking.openURL as jest.Mock).mockReset().mockResolvedValue(undefined);
  mockCreate.mockReset().mockResolvedValue(draft("*999*1234567*5000#"));
  mockHandoff.mockReset().mockResolvedValue({ ok: true });
  mockAccounts.mockReset().mockResolvedValue([MTN]);
  mockApi.loadUtilityCodes.mockReset().mockResolvedValue([WATER]);
  mockApi.loadUtilityIds.mockReset().mockResolvedValue([HOME]);
  mockApi.addUtilityId.mockReset().mockResolvedValue({ ok: true, id: "w-2" });
  mockApi.editUtilityId.mockReset().mockResolvedValue({ ok: true, id: "w-1" });
  mockApi.removeUtilityId.mockReset().mockResolvedValue(true);
  mockApi.setUsualAmount.mockReset().mockResolvedValue({ ok: true, id: "w-1" });
  mockApi.makeMainMeter.mockReset().mockResolvedValue(true);
  setParams({ type: "pay_water", provider: "wasac" });
});

const amount = (value: string) => fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), value);
const payButton = () => screen.getByRole("button", { name: /^Pay( RWF| [\d,.]|$)/ });
const always = () => screen.getByRole("checkbox", { name: "I always pay this amount" });

describe("Utilities", () => {
  const METER: SavedId = { ...HOME, id: "m1", service: "buy_electricity", provider: "reg", name: "House meter" };

  it("lists only what can be paid today or holds a saved number", async () => {
    mockApi.loadUtilities.mockResolvedValue({ codes: [WATER], ids: [HOME, METER], names: {} });
    await render(<Utilities />);
    // Its code is paused, but the number someone saved is still there.
    expect(await screen.findByRole("link", { name: "Cash Power, House meter, Paying isn't available right now" })).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByText("StarTimes")).toBeNull();
    expect(screen.queryByText("TV")).toBeNull();
    await fireEvent.press(screen.getByRole("link", { name: "WASAC, Home, Ready to pay" }));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/pay-utility", params: { type: "pay_water", provider: "wasac", name: "WASAC" } });
  });

  it("keeps the number of a company only staff had added, after its code is paused", async () => {
    mockApi.loadUtilities.mockResolvedValue({ codes: [], ids: [{ ...HOME, service: "pay_tv", provider: "new-tv" }], names: { "new-tv": "New TV" } });
    await render(<Utilities />);
    expect(await screen.findByRole("link", { name: "New TV, Home, Paying isn't available right now" })).toBeTruthy();
  });

  it("says so in words when there is nothing at all", async () => {
    mockApi.loadUtilities.mockResolvedValue({ codes: [], ids: [], names: {} });
    await render(<Utilities />);
    expect(await screen.findByText("Nothing to pay from here yet")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("hides nothing, and calls nothing unavailable, when it can't be read", async () => {
    mockApi.loadUtilities.mockRejectedValue(new Error("offline"));
    await render(<Utilities />);
    expect(await screen.findByText(/Couldn't check the payment codes/)).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(11);
    expect(screen.queryByText("Paying isn't available right now")).toBeNull();
    expect(screen.queryByText("Nothing to pay from here yet")).toBeNull();
  });

  it("says it is checking while it loads, not that there is nothing", async () => {
    mockApi.loadUtilities.mockReturnValue(new Promise(() => undefined));
    await render(<Utilities />);
    expect(screen.getByText("Checking the payment code…")).toBeTruthy();
    expect(screen.queryByText("Nothing to pay from here yet")).toBeNull();
  });
});

describe("Paying from a saved number", () => {
  it("shows the finished code, prepares that payment and opens the dialer with it", async () => {
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    expect(screen.getByText("1234567")).toBeTruthy();
    await amount("5000");
    expect(screen.getByText("*999*1234567*5000#")).toBeTruthy();
    await fireEvent.press(payButton());
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith("tel:*999*1234567*5000%23"));
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      paymentType: "pay_bill", amountMinor: 5000, billingReference: "1234567", recipientName: "Home", sourceAccountId: "acct-1",
      utilityService: { service: "pay_water", provider: "wasac", codeId: "c-water" },
    }));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith("/"));
    expect(mockApi.addUtilityId).not.toHaveBeenCalled();
    expect(mockApi.setUsualAmount).not.toHaveBeenCalled();
  });

  it("remembers the ticked amount for that number, and fills it in next time", async () => {
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    await amount("5000");
    await fireEvent.press(always());
    await fireEvent.press(payButton());
    await waitFor(() => expect(mockApi.setUsualAmount).toHaveBeenCalledWith("w-1", 5000));
  });

  it("fills in the usual amount, and a different amount once doesn't replace it", async () => {
    mockApi.loadUtilityIds.mockResolvedValue([{ ...HOME, usualAmount: 5000 }]);
    mockCreate.mockResolvedValue(draft("*999*1234567*7000#"));
    await render(<PayUtility />);
    expect(await screen.findByDisplayValue("5000")).toBeTruthy();
    expect(always().props.accessibilityState.checked).toBe(true);
    await amount("7000");
    expect(always().props.accessibilityState.checked).toBe(false);
    await fireEvent.press(payButton());
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalled());
    expect(mockApi.setUsualAmount).not.toHaveBeenCalled();
  });

  it("reads a pasted 5.000 as 5,000 and never turns 12.50 into 1,250", async () => {
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    await amount("12.50");
    expect(screen.queryByText(/1250|1,250/)).toBeNull();
    await fireEvent.press(payButton());
    expect(mockCreate).not.toHaveBeenCalled();
    await amount("5.000");
    expect(screen.getByText("*999*1234567*5000#")).toBeTruthy();
  });

  it("never dials when the server built a different code", async () => {
    mockCreate.mockResolvedValue(draft("*999*7654321*5000#"));
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    await amount("5000");
    await fireEvent.press(payButton());
    expect(await screen.findByText("The code for this payment has changed. Check it and try again.")).toBeTruthy();
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("never dials a code withdrawn since the page opened", async () => {
    mockApi.loadUtilityCodes.mockResolvedValueOnce([WATER]).mockResolvedValue([]);
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    await amount("5000");
    await fireEvent.press(payButton());
    expect(await screen.findByText("The code for this payment has changed. Check it and try again.")).toBeTruthy();
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("opens the dialer itself with an older server, and gives the code when the phone can't dial", async () => {
    setPayConfigCache({ servicePayments: false });
    (Linking.openURL as jest.Mock).mockRejectedValue(new Error("no dialer"));
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    await amount("5000");
    await fireEvent.press(payButton());
    expect(await screen.findByText(/We couldn't open your phone's dialer/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Share or copy code" })).toBeTruthy();
    expect(Linking.openURL).toHaveBeenCalledWith("tel:*999*1234567*5000%23");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("asks for no amount when the network does", async () => {
    mockApi.loadUtilityCodes.mockResolvedValue([{ ...WATER, ussd_template: "*999*{ref}#", parameters: [param("ref", "billing_id")] }]);
    await render(<PayUtility />);
    expect(await screen.findByText("Your phone will ask for the amount after you dial.")).toBeTruthy();
    expect(screen.queryByLabelText("Amount (RWF)")).toBeNull();
    await fireEvent.press(payButton());
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith("tel:*999*1234567%23"));
    expect(mockCreate).not.toHaveBeenCalled();
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith("/"));
  });

  it("saves a new number when it is paid", async () => {
    mockApi.loadUtilityIds.mockResolvedValue([]);
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    await fireEvent.changeText(screen.getByLabelText("Water account number"), "123 4567");
    await amount("5000");
    await fireEvent.press(payButton());
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalled());
    expect(mockApi.addUtilityId).toHaveBeenCalledWith(expect.objectContaining({ service: "pay_water", provider: "wasac" }), "1234567", "WASAC 4567");
  });

  it("pays electricity with the meter already saved", async () => {
    setParams({ type: "buy_electricity" });
    mockApi.loadUtilityIds.mockResolvedValue([{ ...HOME, id: "m1", service: "buy_electricity", provider: "reg", number: "04123456789", isMain: true }]);
    mockApi.loadUtilityCodes.mockResolvedValue([{ ...WATER, id: "c-power", intent: "buy_electricity", provider: { slug: "mtn-rwanda", display_name: "MTN" }, parameters: [param("ref", "meter_number"), param("amount", "amount")] }]);
    mockCreate.mockResolvedValue(draft("*999*04123456789*2000#"));
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    await amount("2000");
    await fireEvent.press(payButton());
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith("tel:*999*04123456789*2000%23"));
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ paymentType: "buy_electricity", meterNumber: "04123456789" }));
  });
});

describe("Which account can pay", () => {
  it("starts on the account whose network has the code", async () => {
    mockAccounts.mockResolvedValue([AIRTEL, MTN]);
    await render(<PayUtility />);
    await screen.findByLabelText("Amount (RWF)");
    expect(screen.queryByText(/For now this can only be paid with/)).toBeNull();
  });

  it("names the network that can, and never uses its code from the other", async () => {
    mockAccounts.mockResolvedValue([AIRTEL]);
    await render(<PayUtility />);
    expect(await screen.findByText("For now this can only be paid with MTN MoMo. Choose another account.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Pay/ })).toBeNull();
  });
});

describe("Without a published code", () => {
  it.each([["none", []], ["two that both fit", [WATER, { ...WATER, id: "c-2" }]]])("%s: keeps the number and says paying isn't available", async (_name, codes) => {
    mockApi.loadUtilityCodes.mockResolvedValue(codes);
    mockApi.loadUtilityIds.mockResolvedValueOnce([]).mockResolvedValue([{ ...HOME, id: "w-2" }]);
    await render(<PayUtility />);
    expect(await screen.findByText("Paying isn't available right now")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Pay( RWF|$)/ })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Water account number"), "1234567");
    await fireEvent.changeText(screen.getByLabelText("Name, like Home (optional)"), "Home");
    await fireEvent.press(screen.getByRole("button", { name: "Save number" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(mockApi.addUtilityId).toHaveBeenCalledWith(expect.anything(), "1234567", "Home");
    expect(screen.getByText("1234567")).toBeTruthy();
  });
});

describe("Looking after saved numbers", () => {
  it("edits and removes one", async () => {
    await render(<PayUtility />);
    await fireEvent.press(await screen.findByRole("button", { name: "Edit" }));
    await fireEvent.changeText(screen.getByLabelText("Water account number"), "7654321");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mockApi.editUtilityId).toHaveBeenCalledWith("w-1", "7654321", "Home"));

    const alert = jest.spyOn(Alert, "alert").mockImplementation((_t, _b, buttons) => buttons?.find((b) => b.style === "destructive")?.onPress?.());
    mockApi.loadUtilityIds.mockResolvedValue([]);
    await fireEvent.press(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(mockApi.removeUtilityId).toHaveBeenCalledWith("w-1"));
    expect(await screen.findByLabelText("Water account number")).toBeTruthy();
    alert.mockRestore();
  });

  it("selects the number already saved instead of storing it twice", async () => {
    await render(<PayUtility />);
    await fireEvent.press(await screen.findByRole("button", { name: "Add a number" }));
    await fireEvent.changeText(screen.getByLabelText("Water account number"), "1234567");
    await fireEvent.press(screen.getByRole("button", { name: "Save number" }));
    expect(await screen.findByRole("button", { name: "Edit" })).toBeTruthy();
    expect(mockApi.addUtilityId).not.toHaveBeenCalled();
  });
});

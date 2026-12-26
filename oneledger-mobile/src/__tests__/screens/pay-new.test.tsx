import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";

import PayNew from "@/app/(app)/pay-new";
import { setPayConfigCache } from "@/features/pay/config-cache";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

/** The accounts have loaded: the Send/Pay button stops being disabled. */
async function accountsReady() {
  await waitFor(() => expect(screen.getByRole("button", { name: /^(Send|Pay)$/ })).toBeEnabled());
}
/** What the box took the receiver to be. It is not drawn in the box; screen readers hear it. */
function expectReading(kind: string) {
  expect(screen.getByLabelText("Receiver")).toHaveProp("accessibilityHint", kind);
}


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

const account = { id: "acc1", name: "MTN MoMo" };
const PAY = /^(Send|Pay)( [\d,]+ RWF)?$/;
const openName = async () => {
  const more = screen.queryByRole("button", { name: "Add a name or save this contact" });
  if (more) await fireEvent.press(more);
};

async function expectStoredName(name: string) {
  expect(screen.queryByText(/Name supplied, not provider verified/)).toBeNull();
  await openName();
  expect(screen.getByLabelText("Name (optional)").props.value).toBe(name);
  await fireEvent.press(screen.getByRole("button", { name: "Add a name or save this contact" }));
}

beforeEach(() => {
  resetRouterMock();
  mockCreate.mockReset();
  mockQuick.mockReset().mockResolvedValue([]);
  mockBanks.mockReset().mockResolvedValue([]);
  mockHandoff.mockReset().mockResolvedValue({ ok: false });
  mockOpenUrl.mockReset().mockResolvedValue(undefined);
  mockAccounts.mockReset();
  mockSaved.mockReset();
  mockTemplate.mockReset();
  mockPick.mockReset();
  mockTemplate.mockResolvedValue(null);
  mockSaveContact.mockReset();
  mockSaveContact.mockResolvedValue(null);
  mockRecent.mockReset();
  mockSaved.mockResolvedValue([]);
  mockRecent.mockResolvedValue([]);
  mockAccounts.mockResolvedValue([account]);
  mockCreate.mockResolvedValue({ ok: true, intent: { id: "i1" }, existed: false });
  setParams({ type: "pay_person" });
});

async function fill(recipient: string, amount: string) {
  await fireEvent.changeText(await screen.findByLabelText("Receiver"), recipient);
  await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), amount);
}

describe("Pay a person (from the Pay button)", () => {
  it("prepares a draft from the typed number, amount and account, then opens its status", async () => {
    await render(<PayNew />);
    await fill("078 123 4567", "5,000");
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentType: "pay_person",
        amountMinor: 5000,
        recipientMsisdn: "250781234567",
        sourceAccountId: "acc1",
      }),
    );
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "i1" } }));
  });

  it("refuses a receiver it can't place and sends nothing", async () => {
    await render(<PayNew />);
    await fill("12#4", "5000");
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    expect(await screen.findByText(/start it with \*/)).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockOpenUrl).not.toHaveBeenCalled();
  });

  it("refuses a missing amount", async () => {
    await render(<PayNew />);
    await fill("0781234567", "");
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    expect(await screen.findByText("Enter an amount greater than zero, in whole RWF.")).toBeTruthy();
  });

  it("shows the server's reason when the draft can't be prepared", async () => {
    mockCreate.mockResolvedValue({ ok: false, reason: "error", message: "Not allowed here." });
    await render(<PayNew />);
    await fill("0781234567", "1000");
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    expect(await screen.findByText("Not allowed here.")).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("explains when there is no account to pay from, and offers no way to submit", async () => {
    mockAccounts.mockResolvedValue([]);
    await render(<PayNew />);
    expect(await screen.findByText("You need a mobile-money account in OneLedger to prepare a payment.")).toBeTruthy();
    expect(screen.getByRole("button", { name: PAY }).props.accessibilityState.disabled).toBe(true);
  });
});

describe("the quick transfer row", () => {
  const amy = { key: "pay_person:250781234567", kind: "pay_person", name: "Amy", number: "078 123 4567", trusted: true };
  const shop = { key: "pay_merchant:445566", kind: "pay_merchant", name: "Kigali Shop", number: "445566", trusted: false };

  it("picks a person, asks only for the amount, and prepares with their number", async () => {
    mockQuick.mockResolvedValue([amy, shop]);
    await render(<PayNew />);
    await fireEvent.press(await screen.findByRole("button", { name: "Amy (trusted)" }));
    // The same "To" box shows who was picked, with their name.
    expect(screen.getByLabelText("Receiver").props.value).toBe("078 123 4567");
    // Once under their picture, once with the number.
    expect(screen.getAllByText("Amy")).toHaveLength(1);
    // People and merchants share one row now.
    expect(screen.getByRole("button", { name: "Kigali Shop" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Set amount to 1,000 RWF" }));
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ recipientMsisdn: "250781234567", recipientName: "Amy", amountMinor: 1000 })));
  });

  // Ten digits from 07 would otherwise read as a phone, and 8 to 12 digits as a merchant code.
  it.each(["0788123456", "4002111222"])("fills in the number of their own bank account %s, as an account", async (number) => {
    mockBanks.mockResolvedValue([{ key: "bank:a1", kind: "pay_person", name: "Equity Bank", number, trusted: false, ownBank: true }]);
    await render(<PayNew />);
    await fireEvent.press(await screen.findByRole("button", { name: "Equity Bank" }));
    expect(screen.getByLabelText("Receiver").props.value).toBe(number);
    expectReading("Bank account · eKash");
  });

  it("opens ready from Home, and one tap dials because the payee is the user's own", async () => {
    mockQuick.mockResolvedValue([shop]);
    setParams({ type: "pay_merchant", contact: shop.key });
    mockCreate.mockResolvedValue({ ok: true, intent: { id: "i1", state: "draft", instruction: { ok: true, display: "*1#", telHref: "tel:*1%23" } }, existed: false });
    await render(<PayNew />);
    await waitFor(() => expect(screen.getByLabelText("Receiver").props.value).toBe("445566"));
    await expectStoredName("Kigali Shop");
    expectReading("Merchant code");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockOpenUrl).toHaveBeenCalledWith("tel:*1%23"));
  });

  it("fills nothing for a key that isn't one of the user's own payees", async () => {
    mockQuick.mockResolvedValue([amy]);
    setParams({ type: "pay_person", contact: "pay_person:250788999999" });
    await render(<PayNew />);
    await screen.findByRole("button", { name: "Amy (trusted)" });
    expect(screen.getByLabelText("Receiver").props.value).toBe("");
  });

  it("starts a fresh number from the New tile", async () => {
    mockQuick.mockResolvedValue([amy]);
    await render(<PayNew />);
    await fireEvent.press(await screen.findByRole("button", { name: "Amy (trusted)" }));
    await fireEvent.press(screen.getByRole("button", { name: "Pay a new receiver" }));
    expect(screen.getByLabelText("Receiver").props.value).toBe("");
  });

  it("keeps a typed number when the New tile is tapped again", async () => {
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), "0781234567");
    await fireEvent.press(screen.getByRole("button", { name: "Pay a new receiver" }));
    expect(screen.getByLabelText("Receiver").props.value).toBe("0781234567");
  });

  it("offers amount shortcuts only while the amount is being entered", async () => {
    await render(<PayNew />);
    await screen.findByTestId("pay-keypad");
    expect(screen.queryByRole("button", { name: "Set amount to 500 RWF" })).toBeNull();
    await fireEvent(screen.getByLabelText("Amount (RWF)"), "focus");
    expect(screen.getByRole("button", { name: "Set amount to 500 RWF" })).toBeTruthy();
  });

  it("carries a pasted 5.000 on as 5000 and never a pasted 12.50 as 1250", async () => {
    await render(<PayNew />);
    await screen.findByTestId("pay-keypad");
    const box = () => screen.getByLabelText("Amount (RWF)");
    await fireEvent(box(), "focus");
    await fireEvent.changeText(box(), "5.000");
    await fireEvent.press(screen.getByRole("button", { name: "1" }));
    expect(box().props.value).toBe("50001");
    await fireEvent.changeText(box(), "12.50");
    await fireEvent.press(screen.getByRole("button", { name: "1" }));
    expect(box().props.value).toBe("1");
  });

  it("shows words, not sample digits, in the empty number box", async () => {
    await render(<PayNew />);
    expect((await screen.findByLabelText("Receiver")).props.placeholder).toBe("Number, bank account or merchant code");
  });
});

describe("which account pays", () => {
  const two = [{ id: "acc1", name: "MTN MoMo", provider: "mtn_momo" }, { id: "acc2", name: "Airtel Money", provider: "airtel_money" }];

  it("shows no account in or under the receiver box with one account", async () => {
    await render(<PayNew />);
    await accountsReady();
    expect(screen.queryByRole("button", { name: /Change account/ })).toBeNull();
    expect(screen.queryByLabelText(/Paying from/)).toBeNull();
  });

  it("is a list with two or more, and the choice changes the route", async () => {
    mockAccounts.mockResolvedValue(two);
    mockCreate.mockResolvedValue({ ok: false, message: "x" });
    await render(<PayNew />);
    const field = await screen.findByRole("button", { name: "Paying from MTN MoMo. Change account" });
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "0725885223");
    expectReading("Airtel number · eKash");
    await fireEvent.press(field);
    await fireEvent.press(screen.getByRole("radio", { name: "Airtel Money" }));
    expect(screen.getByRole("button", { name: "Paying from Airtel Money. Change account" })).toBeTruthy();
    expectReading("Airtel number");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "1000");
    await fireEvent.press(screen.getByRole("button", { name: "Send 1,000 RWF" }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ sourceAccountId: "acc2" })));
  });
});

describe("save as contact", () => {
  it("keeps the number and name as a contact after the draft is prepared", async () => {
    await render(<PayNew />);
    await fill("078 123 4567", "1000");
    await openName();
    await fireEvent.changeText(screen.getByLabelText("Name (optional)"), "Amy");
    await fireEvent.press(screen.getByRole("switch", { name: "Save as contact" }));
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    await waitFor(() => expect(mockSaveContact).toHaveBeenCalledWith({ name: "Amy", kind: "phone", number: "0781234567", trusted: false }));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
  });

  it("does not save anything unless asked", async () => {
    await render(<PayNew />);
    await fill("078 123 4567", "1000");
    await openName();
    await fireEvent.changeText(screen.getByLabelText("Name (optional)"), "Amy");
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(mockSaveContact).not.toHaveBeenCalled();
  });

  it("asks for a name first when saving is on, and sends nothing", async () => {
    await render(<PayNew />);
    await fill("078 123 4567", "1000");
    await openName();
    await fireEvent.press(screen.getByRole("switch", { name: "Save as contact" }));
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    expect(await screen.findByText("Add a name to save this contact, or turn saving off.")).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("saves a merchant as a merchant contact", async () => {
    setParams({ type: "pay_merchant" });
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), "123456");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await openName();
    await fireEvent.changeText(screen.getByLabelText("Name (optional)"), "Kigali Shop");
    await fireEvent.press(screen.getByRole("switch", { name: "Save as contact" }));
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    await waitFor(() => expect(mockSaveContact).toHaveBeenCalledWith({ name: "Kigali Shop", kind: "merchant", number: "123456", trusted: false }));
  });

  it("fills the form from a saved contact opened from People and merchants", async () => {
    setParams({ type: "pay_person", saved: "r1" });
    mockSaved.mockResolvedValue([{ id: "r1", name: "Amy", kind: "phone", msisdn: "250781234567", merchantCode: null, trusted: false, relationship: null }]);
    await render(<PayNew />);
    await waitFor(() => expect(screen.getByLabelText("Receiver").props.value).toBe("078 123 4567"));
    await expectStoredName("Amy");
  });
});

describe("from a payment template", () => {
  it("fills a merchant's code, name and usual amount", async () => {
    setParams({ type: "pay_merchant", template: "t1" });
    mockTemplate.mockResolvedValue({ id: "t1", name: "Rent", type: "pay_merchant", defaultAmountMinor: 150000, recipientName: "Landlord", merchantCode: "445566", trustedRecipientId: null });
    await render(<PayNew />);
    await waitFor(() => expect(screen.getByLabelText("Receiver").props.value).toBe("445566"));
    await expectStoredName("Landlord");
    expect(screen.getByLabelText("Amount (RWF)").props.value).toBe("150000");
  });

  it("gets a person's full number from the saved contact the template was linked to", async () => {
    setParams({ type: "pay_person", template: "t2" });
    mockTemplate.mockResolvedValue({ id: "t2", name: "Mum", type: "pay_person", defaultAmountMinor: null, recipientName: null, merchantCode: null, trustedRecipientId: "r9" });
    mockSaved.mockResolvedValue([{ id: "r9", name: "Mum", kind: "phone", msisdn: "250781234567", merchantCode: null, trusted: true, relationship: null }]);
    await render(<PayNew />);
    await waitFor(() => expect(screen.getByLabelText("Receiver").props.value).toBe("078 123 4567"));
    await expectStoredName("Mum");
  });
});

describe("Pay a merchant", () => {
  it("sends the merchant code", async () => {
    setParams({ type: "pay_merchant" });
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), "123456");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ paymentType: "pay_merchant", merchantCode: "123456" })));
  });
});

describe("an unsupported type", () => {
  it("offers nothing to pay", async () => {
    setParams({ type: "buy_airtime" });
    await render(<PayNew />);
    expect(await screen.findByText("Nothing to pay here")).toBeTruthy();
  });
});

describe("Choosing from the phone's contacts", () => {
  it("fills the number and the name, and offers it for a person only", async () => {
    mockPick.mockResolvedValue({ ok: true, contact: { name: "Joe Doe", number: "0788123456" } });
    await render(<PayNew />);
    await fireEvent.press(await screen.findByRole("button", { name: "Choose from my phone's contacts" }));
    await waitFor(() => expect(screen.getByLabelText("Receiver").props.value).toBe("0788123456"));
    await expectStoredName("Joe Doe");
  });
});

describe("Opened from a person's page", () => {
  it("fills the number and the name", async () => {
    setParams({ type: "pay_person", to: "0781234567", name: "Amy" });
    await render(<PayNew />);
    expect((await screen.findByLabelText("Receiver")).props.value).toBe("0781234567");
    await expectStoredName("Amy");
  });
  it("fills a merchant code", async () => {
    setParams({ type: "pay_merchant", to: "123456", name: "Kigali Shop" });
    await render(<PayNew />);
    expect((await screen.findByLabelText("Receiver")).props.value).toBe("123456");
  });
});

describe("Opened from a recurring payment's Pay now", () => {
  it("fills the amount and who it's for, leaving the number to type", async () => {
    setParams({ type: "pay_person", amount: "150000", name: "Landlord" });
    await render(<PayNew />);
    expect((await screen.findByLabelText("Receiver")).props.value).toBe("");
    await expectStoredName("Landlord");
    expect(screen.getByLabelText("Amount (RWF)").props.value).toBe("150000");
  });
  it("ignores an amount that isn't whole RWF", async () => {
    setParams({ type: "pay_person", amount: "12.5" });
    await render(<PayNew />);
    expect((await screen.findByLabelText("Amount (RWF)")).props.value).toBe("");
  });
});

it("prefills a scanned merchant without creating a payment until an amount is entered and submitted", async () => {
  setParams({ type: "pay_merchant", merchantCode: "025406", merchantName: "AIMEE" });
  await render(<PayNew />);
  expect(await screen.findByLabelText("Receiver")).toHaveProp("value", "025406");
  await expectStoredName("AIMEE");
  expect(mockCreate).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
  await fireEvent.press(screen.getByRole("button", { name: PAY }));
  await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ paymentType: "pay_merchant", merchantCode: "025406", recipientName: "AIMEE", amountMinor: 2000 })));
});

describe("one tap pays: the dialer opens with the server's code", () => {
  const code = { ok: true, display: "*182*1*1*0781234567*5000#", telHref: "tel:*182*1*1*0781234567*5000%23" };
  const draft = (over: Record<string, unknown> = {}) => ({ ok: true, intent: { id: "i1", state: "draft", instruction: code, ...over }, existed: false });
  const pay = async () => {
    await render(<PayNew />);
    await fill("078 123 4567", "5000");
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: expect.objectContaining({ id: "i1" }) }));
  };

  it("never dials before the tap, and shows who and how much beside the button", async () => {
    mockCreate.mockResolvedValue(draft());
    await render(<PayNew />);
    await fill("078 123 4567", "5000");
    // Who is in the "To" box; how much is on the button. No second summary line.
    expect(screen.getByLabelText("Receiver").props.value).toBe("078 123 4567");
    expect(screen.queryByTestId("pay-summary")).toBeNull();
    expect(screen.getByRole("button", { name: "Send 5,000 RWF" })).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockOpenUrl).not.toHaveBeenCalled();
  });

  it("dials once and records the hand-off", async () => {
    mockCreate.mockResolvedValue(draft());
    await pay();
    expect(mockOpenUrl).toHaveBeenCalledTimes(1);
    expect(mockOpenUrl).toHaveBeenCalledWith(code.telHref);
    expect(mockHandoff).toHaveBeenCalledWith("i1", { method: "dialer", outcome: "dialer_opened" });
  });

  it("tells the next screen when the dialer opened but couldn't be recorded", async () => {
    mockCreate.mockResolvedValue(draft());
    await pay();
    expect(router.replace).toHaveBeenLastCalledWith({ pathname: "/pay/[id]", params: { id: "i1", dialed: "1" } });
  });

  it("goes Home once the hand-off was recorded, instead of staying on a payment page", async () => {
    mockCreate.mockResolvedValue(draft());
    mockHandoff.mockResolvedValue({ ok: true });
    await render(<PayNew />);
    await fill("078 123 4567", "5000");
    await fireEvent.press(await screen.findByRole("button", { name: PAY }));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith("/"));
    expect(router.replace).not.toHaveBeenCalled();
    expect(mockOpenUrl).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a person's page", { type: "pay_person", to: "0781234567", name: "Amy" }],
    ["a scan", { type: "pay_merchant", merchantCode: "025406", merchantName: "AIMEE" }],
  ])("does not dial in one tap when %s filled in who to pay", async (_name, params) => {
    setParams(params);
    mockCreate.mockResolvedValue(draft());
    await render(<PayNew />);
    await accountsReady();
    expect(screen.queryByText(/You'll check the code before dialing/)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "5000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: "/pay/[id]", params: { id: "i1" } }));
    expect(mockOpenUrl).not.toHaveBeenCalled();
  });

  it("opens the review with the code when the dialer can't open", async () => {
    mockCreate.mockResolvedValue(draft());
    mockOpenUrl.mockRejectedValue(new Error("no handler"));
    await pay();
    expect(mockHandoff).toHaveBeenCalledWith("i1", { method: "dialer", outcome: "dialer_unsupported" });
  });

  it.each([
    ["already handed off", { state: "awaiting_verification" }],
    ["without a verified route", { instruction: null }],
    ["with a code that couldn't be built", { instruction: { ok: false, error: "x" } }],
  ])("does not dial a payment %s", async (_name, over) => {
    mockCreate.mockResolvedValue(draft(over));
    await pay();
    expect(mockOpenUrl).not.toHaveBeenCalled();
    expect(mockHandoff).not.toHaveBeenCalled();
  });
});

describe("the dial pad", () => {
  const press = async (digits: string) => {
    for (const d of digits) await fireEvent.press(screen.getByRole("button", { name: d }));
  };

  it("types the number, moves on to the amount, and deletes", async () => {
    setParams({});
    await render(<PayNew />);
    await accountsReady();
    await press("0781234567");
    await press("50009");
    await fireEvent.press(screen.getByRole("button", { name: "Delete last digit" }));
    expect(screen.getByLabelText("Receiver").props.value).toBe("0781234567");
    expect(screen.getByLabelText("Amount (RWF)").props.value).toBe("5000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: 5000, recipientMsisdn: "250781234567" })));
  });

  it("has no Person and Merchant tabs: one box takes any receiver and names it", async () => {
    await render(<PayNew />);
    await accountsReady();
    expect(screen.queryByRole("tab")).toBeNull();
    const box = screen.getByLabelText("Receiver");
    for (const [typed, kind] of [["0781234567", "MTN number"], ["0725885223", "Airtel number · eKash"], ["000123456789", "Bank account · eKash"], ["445566", "Merchant code"]]) {
      await fireEvent.changeText(box, typed);
      expectReading(kind);
    }
  });

  it("pays a typed merchant code as a merchant, and lets a wrong reading be corrected", async () => {
    await render(<PayNew />);
    await accountsReady();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "445566");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: "Pay 2,000 RWF" }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ paymentType: "pay_merchant", merchantCode: "445566" })));
    await fireEvent.press(screen.getByRole("button", { name: "It's a bank account" }));
    expectReading("Bank account · eKash");
  });

  it("has one More button, with the services icon, and no separate Services button", async () => {
    await render(<PayNew />);
    expect(screen.queryByRole("button", { name: "Services" })).toBeNull();
    await fireEvent.press(await screen.findByRole("button", { name: "More ways to pay" }));
    expect(router.push).toHaveBeenCalledWith("/pay-sheet");
  });
});

it("renders the dial pad without duplicate React keys", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    await render(<PayNew />);
    await screen.findByTestId("pay-keypad");
    expect(error.mock.calls.filter((c) => /same key/i.test(c.map(String).join(" ")))).toEqual([]);
  } finally {
    error.mockRestore();
  }
});

describe("layout around the dial pad", () => {
  afterEach(() => setPayConfigCache(null));

  it("keeps the amount pinned with the pad, outside the scrolling area", async () => {
    await render(<PayNew />);
    await screen.findByTestId("pay-keypad");
    expect(within(screen.getByTestId("pay-footer")).getByLabelText("Amount (RWF)")).toBeTruthy();
    expect(within(screen.getByTestId("pay-footer")).queryByLabelText("Receiver")).toBeNull();
  });

  it("brings the amount and pad back after the name is finished", async () => {
    await render(<PayNew />);
    await fireEvent.press(await screen.findByRole("button", { name: "Add a name or save this contact" }));
    expect(screen.queryByTestId("pay-keypad")).toBeNull();
    await fireEvent(screen.getByLabelText("Name (optional)"), "blur");
    expect(screen.getByTestId("pay-keypad")).toBeTruthy();
    expect(screen.getByLabelText("Amount (RWF)")).toBeTruthy();
  });

  it("opens the scanner from the bubble beside Send without preparing a payment", async () => {
    setPayConfigCache({ scanToPay: true });
    await render(<PayNew />);
    await fireEvent.press(await screen.findByRole("button", { name: "Scan to pay" }));
    expect(router.push).toHaveBeenLastCalledWith("/scan");
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("has no My Banks chip in the people row; it lives under More", async () => {
    setPayConfigCache({ ussdDirectory: true });
    await render(<PayNew />);
    await screen.findByTestId("pay-keypad");
    expect(screen.queryByRole("button", { name: "My Banks" })).toBeNull();
  });

  it("puts the cursor in whichever box the pad is typing into", async () => {
    await render(<PayNew />);
    const number = () => screen.getByLabelText("Receiver").props.selection;
    const amount = () => screen.getByLabelText("Amount (RWF)").props.selection;
    await screen.findByTestId("pay-keypad");
    expect(number()).toEqual({ start: 0, end: 0 });
    expect(amount()).toBeUndefined();
    for (const d of "0781234567") await fireEvent.press(screen.getByRole("button", { name: d }));
    expect(number()).toBeUndefined();
    expect(amount()).toEqual({ start: 0, end: 0 });
  });

  it("bins a quick amount in one go, and backspaces one that was typed", async () => {
    await render(<PayNew />);
    await screen.findByTestId("pay-keypad");
    for (const d of "0781234567") await fireEvent.press(screen.getByRole("button", { name: d }));
    const amount = () => screen.getByLabelText("Amount (RWF)").props.value;
    for (const d of "75") await fireEvent.press(screen.getByRole("button", { name: d }));
    await fireEvent.press(screen.getByRole("button", { name: "Delete last digit" }));
    expect(amount()).toBe("7");
    await fireEvent.press(screen.getByRole("button", { name: "Delete last digit" }));
    await fireEvent.press(screen.getByRole("button", { name: /5,000/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Clear amount" }));
    expect(amount()).toBe("");
    expect(screen.getByLabelText("Receiver").props.value).toBe("0781234567");
  });

  it("has no scan bubble where Scan to pay is off", async () => {
    setPayConfigCache({ scanToPay: false });
    await render(<PayNew />);
    await screen.findByTestId("pay-keypad");
    expect(screen.queryByRole("button", { name: "Scan to pay" })).toBeNull();
  });
});

describe("sent over eKash because of who is being paid", () => {
  const ACCOUNT = "4004100123456789";
  const on = async () => {
    await render(<PayNew />);
    await accountsReady();
  };

  it("accepts the account from contacts and dials the eKash code, with no mobile-money draft", async () => {
    mockPick.mockResolvedValue({ ok: true, contact: { name: "My bank", number: ACCOUNT } });
    await on();
    await fireEvent.press(screen.getByRole("button", { name: "Choose from my phone's contacts" }));
    await waitFor(() => expect(screen.getByLabelText("Receiver").props.value).toBe(ACCOUNT));
    expect(mockPick).toHaveBeenLastCalledWith(undefined, { accounts: true });
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "5000");
    expect(screen.queryByText("My bank")).toBeNull();
    expectReading("Bank account · eKash");
    expect(mockOpenUrl).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockOpenUrl).toHaveBeenCalledWith(`tel:*182*1*2*${ACCOUNT}*5000%23`));
    expect(mockCreate).not.toHaveBeenCalled();
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith("/"));
  });

  it("has no eKash switch: the receiver decides", async () => {
    await on();
    expect(screen.queryByRole("button", { name: /Send over eKash/ })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), ACCOUNT);
    expectReading("Bank account · eKash");
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "0725885223");
    expectReading("Airtel number · eKash");
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "0781234567");
    expect(screen.queryByText(/goes over eKash/)).toBeNull();
  });

  it.each([
    ["0725885223", "0725885223"],
    ["+250 731 234 567", "0731234567"],
    ["000123456789", "000123456789"],
  ])("puts %s in the eKash code as %s, with no server draft", async (typed, sent) => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), typed);
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockOpenUrl).toHaveBeenCalledWith(`tel:*182*1*2*${sent}*2000%23`));
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("sends an MTN number the ordinary way", async () => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "078 123 4567");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ recipientMsisdn: "250781234567" })));
    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty("networkSlug");
  });

  it.each(["781234567", "250781234567"])("asks what %s is, and sends nothing until told", async (typed) => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), typed);
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    expect(await screen.findByText("Say whether this is a phone number or a bank account.")).toBeTruthy();
    expect(mockOpenUrl).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Bank account" }));
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockOpenUrl).toHaveBeenCalledWith(`tel:*182*1*2*${typed}*2000%23`));
  });

  it("never sends an unfinished phone number as a bank account", async () => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "+25078123");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    expect(await screen.findByText(/Enter the full number/)).toBeTruthy();
    expect(mockOpenUrl).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("lets a short code that starts like a phone be paid, after one check", async () => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "0798");
    expectReading("Merchant code");
    expect(screen.getByText("If this is a phone number, 6 digits are missing.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "5000");
    await fireEvent.press(screen.getByRole("button", { name: "Pay 5,000 RWF" }));
    expect(await screen.findByText(/Tap Pay again to pay merchant code 0798/)).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockOpenUrl).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Pay 5,000 RWF" }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ paymentType: "pay_merchant", merchantCode: "0798", amountMinor: 5000 })));
  });

  it("checks again when the amount changes", async () => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "078123456");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await screen.findByText(/Tap Pay again/);
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "3000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    expect(await screen.findByText(/Tap Pay again/)).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("opens Airtel's own menu from an Airtel account, never an MTN-style code", async () => {
    mockAccounts.mockResolvedValue([{ id: "acc2", name: "Airtel Money", provider: "airtel_money" }]);
    await render(<PayNew />);
    await accountsReady();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "0781234567");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    expectReading("MTN number · eKash");
    await fireEvent.press(screen.getByRole("button", { name: "Open Airtel menu" }));
    await waitFor(() => expect(mockOpenUrl).toHaveBeenCalledWith("tel:*500%23"));
    expect(mockOpenUrl).toHaveBeenCalledTimes(1);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(await screen.findByText(/choose the bank or eKash option, then enter 0781234567 and 2,000 RWF/)).toBeTruthy();
  });

  it("holds an eKash amount above the limit", async () => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), ACCOUNT);
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "10000001");
    expect(screen.getByText(/eKash sends up to 10,000,000 RWF/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    expect(mockOpenUrl).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("dials once and goes Home, so the same payment can't be sent by a second tap", async () => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), ACCOUNT);
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    // Nothing to share until the phone has been asked to dial.
    expect(screen.queryByRole("button", { name: "Share or copy code" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith("/"));
    expect(router.dismissTo).toHaveBeenCalledTimes(1);
    expect(mockOpenUrl).toHaveBeenCalledTimes(1);
  });

  it("offers the code to share when the dialer can't open, keeping the amount", async () => {
    mockOpenUrl.mockRejectedValue(new Error("no handler"));
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), ACCOUNT);
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    expect(await screen.findByRole("button", { name: "Share or copy code" })).toBeTruthy();
    expect(screen.getByLabelText("Amount (RWF)").props.value).toBe("2000");
  });

  it("types a long account on the pad without cutting it or jumping to the amount", async () => {
    await on();
    for (const d of "4004100123456789") await fireEvent.press(screen.getByRole("button", { name: d }));
    expect(screen.getByLabelText("Receiver").props.value).toBe("4004100123456789");
    expect(screen.queryByRole("button", { name: "Type letters" })).toBeNull();
  });

  it("refuses anything that could rewrite the code", async () => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), "123*456#");
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    expect(await screen.findByText(/start it with \*/)).toBeTruthy();
    expect(mockOpenUrl).not.toHaveBeenCalled();
  });

  it("saves an account as an account when asked", async () => {
    await on();
    await fireEvent.changeText(screen.getByLabelText("Receiver"), ACCOUNT);
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await openName();
    await fireEvent.changeText(screen.getByLabelText("Name (optional)"), "My bank");
    await fireEvent.press(screen.getByRole("switch", { name: "Save as contact" }));
    await fireEvent(screen.getByLabelText("Name (optional)"), "blur");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockSaveContact).toHaveBeenCalledWith({ name: "My bank", kind: "account", number: ACCOUNT, trusted: false }));
  });

  it("needs a second tap when a link filled in who to pay", async () => {
    setParams({ type: "pay_person", to: "0725885223" });
    await render(<PayNew />);
    await accountsReady();
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "2000");
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    expect(await screen.findByText(/Check this code, then tap Send again/)).toBeTruthy();
    expect(mockOpenUrl).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: PAY }));
    await waitFor(() => expect(mockOpenUrl).toHaveBeenCalledTimes(1));
  });
});

describe("dialling a code of your own", () => {
  const CODE = "*182*7*1*0788123456#";
  it("starts with * and delete on the pad, and no #", async () => {
    await render(<PayNew />);
    expect(await screen.findByRole("button", { name: "Star" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hash" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Delete last digit" })).toHaveLength(1);
  });

  it("flips # into delete's corner after a *, and back once the code is closed", async () => {
    await render(<PayNew />);
    const box = () => screen.getByLabelText("Receiver").props.value;
    await fireEvent.press(await screen.findByRole("button", { name: "Star" }));
    // Delete is still there, now above the pad.
    await fireEvent.press(screen.getByRole("button", { name: "Delete last digit" }));
    expect(box()).toBe("");
    expect(screen.queryByRole("button", { name: "Hash" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Star" }));
    await fireEvent.press(screen.getByRole("button", { name: "1" }));
    await fireEvent.press(screen.getByRole("button", { name: "Hash" }));
    expect(box()).toBe("*1#");
    expect(screen.queryByRole("button", { name: "Hash" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Delete last digit" }));
    expect(box()).toBe("*1");
    expect(screen.getByRole("button", { name: "Hash" })).toBeTruthy();
  });

  it("dials the code as typed, with no draft and no amount", async () => {
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), CODE);
    await fireEvent.press(await screen.findByRole("button", { name: "Dial code" }));
    await waitFor(() => expect(mockOpenUrl).toHaveBeenCalledWith("tel:*182*7*1*0788123456%23"));
    expect(mockCreate).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Amount (RWF)")).toBeNull();
  });

  it("waits for the closing # before it will dial", async () => {
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), "*182*7");
    expect(screen.getByRole("button", { name: "Dial code" }).props.accessibilityState?.disabled).toBe(true);
    expect(mockOpenUrl).not.toHaveBeenCalled();
  });

  it("saves the code under a name and shows it in the row", async () => {
    await render(<PayNew />);
    await fireEvent.changeText(await screen.findByLabelText("Receiver"), CODE);
    await fireEvent.changeText(await screen.findByLabelText("Name this code"), "Airtime for me");
    await fireEvent.press(screen.getByRole("button", { name: "Save code" }));
    expect(await screen.findByRole("button", { name: "Airtime for me" })).toBeTruthy();
  });
});

describe("the clear button", () => {
  it("sits on the amount row and erases the receiver box: one digit on tap, all on hold", async () => {
    await render(<PayNew />);
    for (const d of ["0", "7", "8", "8"]) await fireEvent.press(await screen.findByRole("button", { name: d }));
    expect(screen.getByLabelText("Receiver").props.value).toBe("0788");
    await fireEvent.press(screen.getByRole("button", { name: "Delete last digit" }));
    expect(screen.getByLabelText("Receiver").props.value).toBe("078");
    await fireEvent(screen.getByRole("button", { name: "Delete last digit" }), "longPress");
    expect(screen.getByLabelText("Receiver").props.value).toBe("");
  });
});

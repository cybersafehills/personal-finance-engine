import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import AddTransaction from "@/app/(app)/add-transaction";
import { ManualEntryError } from "@/features/manual/actions";
import { resetRouterMock, router } from "@/test/router-mock";

const mockListAccounts = jest.fn();
const mockCreate = jest.fn();
const mockIds = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
let mockUuid = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockUuid}` }));
jest.mock("@/features/manual/actions", () => {
  const actual = jest.requireActual("@/features/manual/actions");
  return {
    ...actual,
    listManualAccounts: () => mockListAccounts(),
    createManualTransaction: (args: unknown, ids: unknown) => {
      mockIds(ids);
      return mockCreate(args);
    },
  };
});

const mockSimilar = jest.fn();
jest.mock("@/features/manual/similar", () => ({ findSimilarEntries: (...args: unknown[]) => mockSimilar(...args) }));

const momo = { id: "acct-1", name: "MTN MoMo", workspaceId: "w1", currency: "RWF" };
const euro = { id: "acct-2", name: "Euro savings", workspaceId: "w1", currency: "EUR" };

beforeEach(() => {
  resetRouterMock();
  mockListAccounts.mockReset();
  mockCreate.mockReset();
  mockIds.mockReset();
  mockSimilar.mockReset();
  mockSimilar.mockResolvedValue([]);
});

describe("Add transaction screen", () => {
  it("saves a money-out entry and opens its detail", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    mockCreate.mockResolvedValue("new-txn-id");
    await render(<AddTransaction />);

    await fireEvent.changeText(await screen.findByLabelText("Amount (RWF)"), "4200");
    await fireEvent.changeText(screen.getByLabelText("Fee (optional)"), "100");
    await fireEvent.changeText(screen.getByLabelText("Who or what (optional)"), "Kigali Fresh");
    await fireEvent.press(screen.getByText("Add transaction"));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate).toHaveBeenCalledWith({
      p_account_id: "acct-1",
      p_transaction_type: "merchant_payment",
      p_direction: "out",
      p_amount_minor: 4200,
      p_fee_minor: 100,
      p_occurred_at: expect.any(String),
      p_counterparty_name: "Kigali Fresh",
      p_notes: null,
    });
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: "/transaction/[id]",
        params: { id: "new-txn-id" },
      }),
    );
  });

  it("shows francs typed with a dot as thousands before saving, on a whole-number keypad", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    mockCreate.mockResolvedValue("new-txn-id");
    await render(<AddTransaction />);

    const field = await screen.findByLabelText("Amount (RWF)");
    expect(field.props.keyboardType).toBe("number-pad");
    await fireEvent.changeText(field, "5.000");
    expect(screen.getByText("Amount: RWF 5,000")).toBeTruthy();
    await fireEvent.press(screen.getByText("Add transaction"));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ p_amount_minor: 5000 })));
  });

  it("saves once when Save is tapped twice before the screen redraws", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    mockCreate.mockResolvedValue("new-txn-id");
    await render(<AddTransaction />);
    await fireEvent.changeText(await screen.findByLabelText("Amount (RWF)"), "4200");
    const button = screen.getByRole("button", { name: "Add transaction" });
    await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    // A slower second tap lands while the screen is still closing.
    await fireEvent.press(button);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("OL-IOS-030: trying the same entry again keeps its ids; changing it makes a new one", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    mockCreate.mockRejectedValue(new ManualEntryError("Lost connection."));
    await render(<AddTransaction />);
    const tryToSave = async (times: number) => {
      await fireEvent.press(screen.getByText("Add transaction"));
      await waitFor(() => expect(mockIds).toHaveBeenCalledTimes(times));
      await screen.findByText("Lost connection.");
    };

    await fireEvent.changeText(await screen.findByLabelText("Amount (RWF)"), "4200");
    await tryToSave(1);
    await tryToSave(2);
    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "4300");
    await tryToSave(3);

    const [first, second, third] = mockIds.mock.calls.map(([ids]) => ids);
    expect(second).toEqual(first);
    expect(third.opId).not.toBe(first.opId);
    expect(third.transactionId).not.toBe(first.transactionId);
  });

  it("explains a missing amount and does not call the server", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    await render(<AddTransaction />);

    await fireEvent.press(await screen.findByText("Add transaction"));

    expect(await screen.findByText("Enter a valid amount.")).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("switches to money in, offering only money-in kinds, with no fee field", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    mockCreate.mockResolvedValue("in-id");
    await render(<AddTransaction />);

    expect(await screen.findByLabelText("Fee (optional)")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Money in" }));
    expect(screen.queryByLabelText("Fee (optional)")).toBeNull();
    // The kind follows the direction, and the list only holds money-in kinds.
    await fireEvent.press(screen.getByRole("button", { name: /What happened: Received money/ }));
    expect(screen.getByRole("radio", { name: "Cash deposit" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Paid a merchant" })).toBeNull();

    await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "5000");
    await fireEvent.press(screen.getByText("Add transaction"));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate.mock.calls[0][0]).toMatchObject({
      p_transaction_type: "money_received",
      p_direction: "in",
      p_amount_minor: 5000,
      p_fee_minor: 0,
    });
  });

  it("shows direction as one segmented control and follows the chosen type", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    await render(<AddTransaction />);
    const out = await screen.findByRole("radio", { name: "Money out" });
    expect(out.props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole("radio", { name: "Money in" }));
    expect(screen.getByRole("radio", { name: "Money in" }).props.accessibilityState.selected).toBe(true);
    expect(screen.queryByLabelText("Fee (optional)")).toBeNull();
    // The 9 transaction types are one selector, not a cloud of pills.
    expect(screen.queryByRole("button", { name: "Cash deposit" })).toBeNull();
  });

  it("lets the person choose an account and uses its currency", async () => {
    mockListAccounts.mockResolvedValue([momo, euro]);
    mockCreate.mockResolvedValue("eur-id");
    await render(<AddTransaction />);

    await fireEvent.press(await screen.findByRole("button", { name: /Account: MTN MoMo \(RWF\)/ }));
    await fireEvent.press(screen.getByRole("radio", { name: "Euro savings (EUR)" }));
    await fireEvent.changeText(screen.getByLabelText("Amount (EUR)"), "12.50");
    await fireEvent.press(screen.getByText("Add transaction"));

    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate.mock.calls[0][0]).toMatchObject({ p_account_id: "acct-2", p_amount_minor: 1250 });
  });

  it("keeps the form and shows the reason when saving fails", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    mockCreate.mockRejectedValue(new ManualEntryError("You can't add transactions to this account."));
    await render(<AddTransaction />);

    await fireEvent.changeText(await screen.findByLabelText("Amount (RWF)"), "100");
    await fireEvent.press(screen.getByText("Add transaction"));

    expect(await screen.findByText("You can't add transactions to this account.")).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    // Still editable, and the button works again.
    expect(screen.getByLabelText("Amount (RWF)")).toBeTruthy();
    expect(screen.getByText("Add transaction")).toBeTruthy();
  });

  it("asks for a date when picking a custom time, and rejects a bad one", async () => {
    mockListAccounts.mockResolvedValue([momo]);
    await render(<AddTransaction />);

    await fireEvent.changeText(await screen.findByLabelText("Amount (RWF)"), "100");
    await fireEvent.press(screen.getByText("Pick a date"));
    await fireEvent.changeText(screen.getByLabelText("Date (YYYY-MM-DD)"), "2026-02-30");
    await fireEvent.press(screen.getByText("Add transaction"));

    expect(await screen.findByText("That date doesn't exist.")).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("tells the person to add an account first when there are none", async () => {
    mockListAccounts.mockResolvedValue([]);
    await render(<AddTransaction />);
    expect(await screen.findByText("Add an account first")).toBeTruthy();
  });

  it("offers a retry when the accounts cannot be loaded", async () => {
    mockListAccounts.mockRejectedValue(new Error("network"));
    await render(<AddTransaction />);
    expect(await screen.findByText("Try again")).toBeTruthy();
  });

  describe("when the payment may already be recorded", () => {
    const captured = { id: "sms-1", counterparty: "KIGALI FRESH", source: "mtn_momo", occurredAt: "2026-12-01T10:00:00.000Z" };

    async function submitWithMatch() {
      mockListAccounts.mockResolvedValue([momo]);
      mockCreate.mockResolvedValue("new-txn-id");
      mockSimilar.mockResolvedValue([captured]);
      await render(<AddTransaction />);
      await fireEvent.changeText(await screen.findByLabelText("Amount (RWF)"), "5000");
      await fireEvent.press(screen.getByText("Add transaction"));
      expect(await screen.findByText("This may already be recorded")).toBeTruthy();
    }

    it("asks before saving and can open the recorded one", async () => {
      await submitWithMatch();
      expect(mockCreate).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole("button", { name: /^Open KIGALI FRESH/ }));
      expect(router.push).toHaveBeenCalledWith({ pathname: "/transaction/[id]", params: { id: "sms-1" } });
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("saves once when the person says it is a different one", async () => {
      await submitWithMatch();
      await fireEvent.press(screen.getByText("It's a different one, add it"));
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
      expect(mockCreate.mock.calls[0][0]).toMatchObject({ p_amount_minor: 5000 });
      expect(mockSimilar).toHaveBeenCalledTimes(1);
    });

    it("drops the warning when the amount changes, and checks again", async () => {
      await submitWithMatch();
      mockSimilar.mockResolvedValue([]);
      await fireEvent.changeText(screen.getByLabelText("Amount (RWF)"), "6000");
      expect(screen.queryByText("This may already be recorded")).toBeNull();
      await fireEvent.press(screen.getByText("Add transaction"));
      await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
      expect(mockSimilar).toHaveBeenCalledTimes(2);
    });
  });
});

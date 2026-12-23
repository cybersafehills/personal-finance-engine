import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import AddTransaction from "@/app/(app)/add-transaction";
import VoidedTransactions from "@/app/(app)/voided-transactions";
import { VoidCard } from "@/features/transactions/VoidCard";
import { VoidError, type VoidState } from "@/features/transactions/void";
import { setLocale } from "@/i18n/store";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

const mockVoid = jest.fn();
const mockRestore = jest.fn();
const mockList = jest.fn();
const mockDraft = jest.fn();
const mockCreate = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/transactions/void", () => ({
  ...jest.requireActual("@/features/transactions/void"),
  voidTransaction: (...args: unknown[]) => mockVoid(...args),
  restoreTransaction: (...args: unknown[]) => mockRestore(...args),
  listVoided: () => mockList(),
  getCorrectionDraft: (id: string) => mockDraft(id),
}));
jest.mock("@/features/manual/actions", () => ({
  ...jest.requireActual("@/features/manual/actions"),
  listManualAccounts: async () => [
    { id: "a0", name: "Cash", workspaceId: "w1", currency: "RWF" },
    { id: "a1", name: "MTN MoMo", workspaceId: "w1", currency: "RWF" },
  ],
  createManualTransaction: (args: unknown) => mockCreate(args),
}));

const live: VoidState = { canChange: true, voided: null };
const gone: VoidState = { canChange: true, voided: { at: "2026-12-20T10:00:00Z", by: "you", reason: "wrong_details" } };
const card = async (state: VoidState | null) => {
  const onChanged = jest.fn();
  const onCorrect = jest.fn();
  await render(<VoidCard transactionId="t1" state={state} onChanged={onChanged} onCorrect={onCorrect} />);
  return { onChanged, onCorrect };
};

beforeEach(() => {
  resetRouterMock();
  [mockVoid, mockRestore, mockList, mockDraft, mockCreate].forEach((m) => m.mockReset());
  mockVoid.mockResolvedValue(undefined);
  mockRestore.mockResolvedValue(undefined);
});
afterEach(() => setLocale("en"));

describe("removing a transaction", () => {
  it("asks first, then sends the chosen reason once", async () => {
    const { onChanged } = await card(live);
    await fireEvent.press(screen.getByText("Remove this entry"));
    expect(mockVoid).not.toHaveBeenCalled();
    expect(screen.getByText(/Statements you already made don't change/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Why\?/ }));
    await fireEvent.press(screen.getByRole("radio", { name: "It is here twice" }));
    await fireEvent.press(screen.getByText("Remove it"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(mockVoid).toHaveBeenCalledTimes(1);
    expect(mockVoid).toHaveBeenCalledWith("t1", "entered_twice");
  });

  it("can be cancelled", async () => {
    await card(live);
    await fireEvent.press(screen.getByText("Remove this entry"));
    await fireEvent.press(screen.getByText("Keep it"));
    expect(screen.getByText("Remove this entry")).toBeTruthy();
    expect(mockVoid).not.toHaveBeenCalled();
  });

  it("shows why it was refused, and reports no change", async () => {
    mockVoid.mockRejectedValue(new VoidError("This pays a bill."));
    const { onChanged } = await card(live);
    await fireEvent.press(screen.getByText("Remove this entry"));
    await fireEvent.press(screen.getByText("Remove it"));
    expect(await screen.findByText("This pays a bill.")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("offers nothing to someone who can't change it, or when unknown", async () => {
    await card({ canChange: false, voided: null });
    expect(screen.queryByText("Remove this entry")).toBeNull();
    await card(null);
    expect(screen.queryByText("Remove this entry")).toBeNull();
  });
});

describe("a voided transaction", () => {
  it("says so, with who and why, and can be put back", async () => {
    const { onChanged, onCorrect } = await card(gone);
    expect(screen.getByText("Voided")).toBeTruthy();
    expect(screen.getByText(/The amount or details are wrong · Removed by you/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Add it again, corrected"));
    expect(onCorrect).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText("Put it back"));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(mockRestore).toHaveBeenCalledWith("t1");
  });

  it("reads in French", async () => {
    setLocale("fr");
    await card(gone);
    expect(screen.getByText("Annulée")).toBeTruthy();
    expect(screen.getByText("La remettre")).toBeTruthy();
  });

  it("stays reachable from the list of voided entries", async () => {
    mockList.mockResolvedValue([
      { id: "t1", transaction_type: "merchant_payment", currency: "RWF", amount_rwf: 50000, counterparty_name: "Shop", occurred_at: "2026-12-20T10:00:00Z", void_reason: "other" },
    ]);
    await render(<VoidedTransactions />);
    await fireEvent.press(await screen.findByText("Shop"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/transaction/[id]", params: { id: "t1" } });
  });

  it("starts the add form from its details, on its own wallet and date", async () => {
    setParams({ correct: "t1" });
    mockDraft.mockResolvedValue({
      accountId: "a1", transactionType: "merchant_payment", direction: "out", amountText: "50000", feeText: "250",
      dateText: "2026-12-20", timeText: "12:15", counterpartyName: "Shop", notes: "",
    });
    mockCreate.mockResolvedValue("t2");
    await render(<AddTransaction />);
    await fireEvent.changeText(await screen.findByDisplayValue("50000"), "5000");
    await fireEvent.press(screen.getByText("Add transaction"));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      p_account_id: "a1", p_amount_minor: 5000, p_fee_minor: 250, p_counterparty_name: "Shop",
      p_occurred_at: "2026-12-20T10:15:00.000Z",
    }));
  });
});

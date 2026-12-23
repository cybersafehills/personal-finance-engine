import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import RecurringEdit from "@/app/(app)/recurring-edit";
import { router, setParams } from "@/test/router-mock";

const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockGet = jest.fn();
const mockPrefill = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1" } } }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ active: { id: "w1", role: "owner" }, activeId: "w1" }) }));
let mockFlags: { recurring?: boolean } | null = { recurring: true };
jest.mock("@/features/more/flags-cache", () => ({ useMoreFlagsState: () => ({ flags: mockFlags, ready: true }) }));
jest.mock("@/features/pay/accounts", () => ({
  listPayerAccounts: async () => [{ id: "a1", name: "MoMo", currency: "RWF", workspaceId: "w1", provider: "mtn_momo", ownerUserId: "u1" }],
}));
jest.mock("@/features/recurring/display", () => ({ ...jest.requireActual("@/features/recurring/display"), kigaliToday: () => "2026-12-18" }));
jest.mock("@/features/recurring/queries", () => ({
  getRecurring: (...a: unknown[]) => mockGet(...a),
  prefillFromTransaction: (...a: unknown[]) => mockPrefill(...a),
  createRecurring: (...a: unknown[]) => mockCreate(...a),
  updateRecurring: (...a: unknown[]) => mockUpdate(...a),
}));

const prefill = { transactionId: "t1", name: "Landlord", direction: "out", amountMinor: 150000, currency: "RWF",
  accountId: "a1", counterpartyName: "Landlord", category: "Housing", date: "2026-12-05" };

beforeEach(() => {
  mockFlags = { recurring: true };
  mockCreate.mockReset().mockResolvedValue("r1");
  mockUpdate.mockReset().mockResolvedValue(undefined);
  mockGet.mockReset();
  mockPrefill.mockReset().mockResolvedValue(prefill);
  router.back.mockClear();
});

describe("Add a recurring payment", () => {
  it("fills in from a transaction and saves once; that transaction's own date counts as paid", async () => {
    setParams({ txn: "t1" });
    await render(<RecurringEdit />);
    expect(await screen.findByDisplayValue("Landlord")).toBeTruthy();
    expect(screen.getByDisplayValue("150000")).toBeTruthy();
    expect(screen.getByText("Every month on the 5th")).toBeTruthy();
    expect(screen.getByText("Next: 5 Jan 2027, 5 Feb 2027, 5 Mar 2027")).toBeTruthy();
    // Today's transaction: the first reminder is next month's, not today's.
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0][0]).toMatchObject({ name: "Landlord", amount_minor: 150000, next_due_date: "2027-01-05", account_id: "a1" });
    expect(mockCreate.mock.calls[0][2]).toEqual(prefill);
    expect(router.back).toHaveBeenCalled();
  });

  it("adds one payment when Save is tapped twice before the screen redraws", async () => {
    setParams({ txn: "t1" });
    await render(<RecurringEdit />);
    await screen.findByDisplayValue("Landlord");
    const button = screen.getByRole("button", { name: "Save" });
    await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    // A slower second tap lands while the screen is still closing.
    await fireEvent.press(button);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("says what is missing instead of saving", async () => {
    setParams({});
    await render(<RecurringEdit />);
    await fireEvent.press(await screen.findByText("Save"));
    expect(await screen.findByText("Give it a name, like Rent or School fees.")).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("does not move the due date when only the name changes", async () => {
    mockGet.mockResolvedValue({ id: "r1", name: "Rent", direction: "out", amountMinor: 150000, amountVaries: false, currency: "RWF",
      accountId: "a1", accountName: "MoMo", counterpartyName: null, cadence: "monthly", intervalCount: 1, anchorDate: "2026-01-05",
      nextDueDate: "2026-12-05", endsOn: null, reminderDaysBefore: 1, status: "active", lastSettledOn: null, lastSettledAction: null, settledByMatch: false, note: null, sourceTransactionId: null });
    setParams({ id: "r1" });
    await render(<RecurringEdit />);
    await fireEvent.changeText(await screen.findByDisplayValue("Rent"), "House rent");
    expect(screen.queryByDisplayValue("House rent")).toBeTruthy();
    await fireEvent.press(screen.getByText("Save changes"));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: "r1", nextDueDate: "2026-12-05" }),
      expect.objectContaining({ name: "House rent" }), "2026-12-18"));
  });

  it("says so when the payment is gone", async () => {
    mockGet.mockResolvedValue(null);
    setParams({ id: "gone" });
    await render(<RecurringEdit />);
    expect(await screen.findByText("That recurring payment isn't in this Space any more.")).toBeTruthy();
  });

  it("lets the last one of an overdue payment be renamed", async () => {
    mockGet.mockResolvedValue({ id: "r1", name: "Rent", direction: "out", amountMinor: 150000, amountVaries: false, currency: "RWF",
      accountId: "a1", accountName: "MoMo", counterpartyName: null, cadence: "monthly", intervalCount: 1, anchorDate: "2026-01-05",
      nextDueDate: "2026-12-05", endsOn: "2026-12-31", reminderDaysBefore: 1, status: "active", lastSettledOn: null, lastSettledAction: null, settledByMatch: false, note: null, sourceTransactionId: null });
    setParams({ id: "r1" });
    await render(<RecurringEdit />);
    await fireEvent.changeText(await screen.findByDisplayValue("Rent"), "Last rent");
    await fireEvent.press(screen.getByText("Save changes"));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }),
      expect.objectContaining({ name: "Last rent", ends_on: "2026-12-31" }), "2026-12-18"));
  });

  it("opens nothing when the feature is off, even from a link", async () => {
    mockFlags = { recurring: false };
    setParams({ txn: "t1" });
    await render(<RecurringEdit />);
    expect(await screen.findByText("Recurring payments aren't available in this Space yet.")).toBeTruthy();
    expect(mockPrefill).not.toHaveBeenCalled();
    expect(screen.queryByText("Save")).toBeNull();
  });
});

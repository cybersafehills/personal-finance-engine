import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import Recurring from "@/app/(app)/recurring";
import { PrivacyProvider } from "@/features/privacy/PrivacyProvider";
import { resetLocaleForTests } from "@/i18n";
import type { RecurringPayment } from "@/features/recurring/queries";
import { router } from "@/test/router-mock";

const mockStoreGet = jest.fn();
let mockFlags: { recurring?: boolean; assistedPay?: boolean } | null = { recurring: true, assistedPay: true };
let mockRole = "owner";
const mockList = jest.fn();
const mockSettle = jest.fn();
const mockUndo = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: () => mockStoreGet(), set: async () => {} } }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: null }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ active: { id: "w1", role: mockRole }, activeId: "w1" }) }));
jest.mock("@/features/more/flags-cache", () => ({ useMoreFlagsState: () => ({ flags: mockFlags, ready: true }) }));
jest.mock("@/features/recurring/display", () => ({ ...jest.requireActual("@/features/recurring/display"), kigaliToday: () => "2026-12-18" }));
jest.mock("@/features/recurring/queries", () => ({
  ...jest.requireActual("@/features/recurring/queries"),
  listRecurring: () => mockList(),
  settleRecurring: (...a: unknown[]) => mockSettle(...a),
  undoRecurringMatch: (...a: unknown[]) => mockUndo(...a),
  pauseRecurring: jest.fn(async () => {}),
  resumeRecurring: jest.fn(async () => {}),
  deleteRecurring: jest.fn(async () => {}),
}));

const rent: RecurringPayment = {
  id: "r1", name: "Rent", direction: "out", amountMinor: 150000, amountVaries: false, currency: "RWF", accountId: "a1",
  accountName: "MoMo", counterpartyName: null, cadence: "monthly", intervalCount: 1, anchorDate: "2026-01-19",
  nextDueDate: "2026-12-19", endsOn: null, reminderDaysBefore: 1, status: "active", lastSettledOn: null,
  lastSettledAction: null, settledByMatch: false, note: null, sourceTransactionId: null,
};
const salary: RecurringPayment = { ...rent, id: "r2", name: "Salary", direction: "in", amountMinor: 400000, anchorDate: "2026-01-25", nextDueDate: "2026-12-25" };

const show = (prefs: object = {}) => {
  mockStoreGet.mockResolvedValue(JSON.stringify(prefs));
  return render(<PrivacyProvider userId="u1"><Recurring /></PrivacyProvider>);
};

beforeEach(() => {
  mockFlags = { recurring: true, assistedPay: true };
  mockRole = "owner";
  mockList.mockReset().mockResolvedValue([rent, salary]);
  mockSettle.mockReset().mockResolvedValue("2027-01-19");
  mockUndo.mockReset().mockResolvedValue(undefined);
  router.push.mockClear();
});

describe("Recurring payments screen", () => {
  it("speaks French when French is chosen", async () => {
    resetLocaleForTests("fr");
    try {
      await show();
      expect(await screen.findByText("Paiements récurrents")).toBeTruthy();
      expect(screen.getByText("Dû demain")).toBeTruthy();
      expect(screen.getByText("Attendu dans 7 jours")).toBeTruthy();
      expect(screen.getByText("Chaque mois le 19 · MoMo")).toBeTruthy();
      expect(screen.getByText("150\u00a0000\u00a0RWF")).toBeTruthy();
      expect(screen.getByText("Environ 150\u00a0000\u00a0RWF de sorties · 400\u00a0000\u00a0RWF d’entrées par mois")).toBeTruthy();
      expect(screen.getAllByText("Payé").length).toBeGreaterThan(0);
      expect(screen.getByText("Reçu")).toBeTruthy();
      expect(screen.getAllByText("Payer maintenant").length).toBeGreaterThan(0);
    } finally {
      resetLocaleForTests("en");
    }
  });

  it("shows what is due next, in words, with the monthly total", async () => {
    await show();
    expect(await screen.findByText("Rent")).toBeTruthy();
    expect(screen.getByText("Due tomorrow")).toBeTruthy();
    expect(screen.getByText("Expected in 7 days")).toBeTruthy();
    expect(screen.getByText("Every month on the 19th · MoMo")).toBeTruthy();
    expect(screen.getByText("About RWF 150,000 going out · RWF 400,000 coming in a month")).toBeTruthy();
  });

  it("marks the due date it showed as paid", async () => {
    await show();
    await fireEvent.press((await screen.findAllByText("Paid"))[0]);
    await waitFor(() => expect(mockSettle).toHaveBeenCalledWith("r1", "2026-12-19", "paid"));
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(2));
  });

  it("says 'Received' for money coming in, and skipping is its own action", async () => {
    await show();
    await fireEvent.press(await screen.findByText("Received"));
    await waitFor(() => expect(mockSettle).toHaveBeenCalledWith("r2", "2026-12-25", "paid"));
    await fireEvent.press(screen.getAllByText("Skip this one")[0]);
    await waitFor(() => expect(mockSettle).toHaveBeenCalledWith("r1", "2026-12-19", "skipped"));
  });

  it("Pay now pays the same person again, with the amount filled in", async () => {
    mockList.mockResolvedValue([{ ...rent, sourceTransactionId: "t9" }, salary]);
    await show();
    await fireEvent.press(await screen.findByText("Pay now"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/pay-again", params: { txn: "t9", amount: "150000" } });
    // Preparing a payment is not paying it: nothing is marked paid until the person says so.
    expect(mockSettle).not.toHaveBeenCalled();
  });

  it("Pay now on one set up by hand opens the pay form with the amount and who it's for", async () => {
    mockList.mockResolvedValue([{ ...rent, counterpartyName: "Landlord" }]);
    await show();
    await fireEvent.press(await screen.findByText("Pay now"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/pay-new", params: { type: "pay_person", amount: "150000", name: "Landlord" } });
  });

  it("offers no Pay now where paying from OneLedger is off", async () => {
    mockFlags = { recurring: true, assistedPay: false };
    await show();
    expect(await screen.findByText("Rent")).toBeTruthy();
    expect(screen.queryByText("Pay now")).toBeNull();
  });

  it("offers no Pay now for money coming in", async () => {
    mockList.mockResolvedValue([salary]);
    await show();
    expect(await screen.findByText("Received")).toBeTruthy();
    expect(screen.queryByText("Pay now")).toBeNull();
  });

  it("offers to add one when there are none", async () => {
    mockList.mockResolvedValue([]);
    await show();
    await fireEvent.press(await screen.findByText("Add a recurring payment"));
    expect(router.push).toHaveBeenCalledWith("/recurring-edit");
  });

  it("says when a payment that went out settled it, and undoes that on request", async () => {
    mockList.mockResolvedValue([{ ...rent, nextDueDate: "2027-01-19", lastSettledOn: "2026-12-19", lastSettledAction: "paid", settledByMatch: true }]);
    await show();
    expect(await screen.findByText("Marked paid for 19 Dec: a matching payment went out.")).toBeTruthy();
    await fireEvent.press(screen.getByText("That wasn't it"));
    await waitFor(() => expect(mockUndo).toHaveBeenCalledWith("r1"));
  });

  it("says nothing about a match when a person marked it paid", async () => {
    mockList.mockResolvedValue([{ ...rent, lastSettledOn: "2026-11-19", lastSettledAction: "paid" }]);
    await show();
    expect(await screen.findByText("Rent")).toBeTruthy();
    expect(screen.queryByText("That wasn't it")).toBeNull();
  });

  it("lets a viewer look but not change anything", async () => {
    mockRole = "viewer";
    await show();
    expect(await screen.findByText("Rent")).toBeTruthy();
    expect(screen.queryByText("Paid")).toBeNull();
    expect(screen.queryByText("Pay now")).toBeNull();
    expect(screen.queryByText("Edit")).toBeNull();
  });

  it("hides amounts and totals under full privacy", async () => {
    await show({ full: true });
    expect(await screen.findByText("Rent")).toBeTruthy();
    expect(screen.queryByText(/150,000|400,000/)).toBeNull();
  });

  it("stays closed when the feature is off for this Space", async () => {
    mockFlags = { recurring: false };
    await show();
    expect(await screen.findByText("Recurring payments aren't available in this Space yet.")).toBeTruthy();
    expect(mockList).not.toHaveBeenCalled();
  });
});

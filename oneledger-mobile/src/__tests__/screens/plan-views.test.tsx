import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import AllWallets from "@/app/(app)/all-wallets";
import BusinessCashFlow from "@/app/(app)/business-cash-flow";
import { parseInsightsResponse } from "@/features/insights/parse";
import { parseBusinessView, parseWalletsView } from "@/features/insights/plan-views";
import { resetRouterMock } from "@/test/router-mock";

const mockGet = jest.fn();
let mockSpace = { id: "w1", name: "Kigali Shop", kind: "organization" };
const mockPrivacy = { amountsHidden: false, fullPrivacy: false };

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: mockSpace.id, spaces: [mockSpace], active: mockSpace }) }));
jest.mock("@/features/privacy/PrivacyProvider", () => ({ usePrivacy: () => mockPrivacy }));
jest.mock("@/api/bearer", () => ({ ...jest.requireActual("@/api/bearer"), bearerGet: (path: string) => mockGet(path) }));

// The shapes serializeWalletsCurrency / serializeBusinessCashFlow produce on the server.
const cmp = (now: string, before: string | null, delta: string | null) => ({ current_minor: now, previous_minor: before, delta_minor: delta, delta_bps: null });
const flow = {
  currency: "RWF", money_in_minor: "100000", money_out_minor: "45000", net_minor: "55000",
  compare: { money_in: cmp("100000", "50000", "50000"), money_out: cmp("45000", "45000", "0"), net: cmp("55000", null, null) },
  wallets: [
    { wallet_id: "a", name: "MoMo", balance_minor: "80000", balance_status: "confirmed", balance_as_of: null, money_in_minor: "100000", money_out_minor: "41000", net_minor: "59000", out_share_bps: 9111 },
    { wallet_id: "b", name: "Bank", balance_minor: null, balance_status: "unavailable", balance_as_of: null, money_in_minor: "0", money_out_minor: "0", net_minor: "0", out_share_bps: 0 },
  ],
  other: { money_in_minor: "0", money_out_minor: "4000" },
};
const balance = { total_minor: "80000", wallets_counted: 1, unknown: ["Bank"], out_of_date: [] };
const walletsBody = {
  ok: true, workspace_id: "w1", currencies: [{ ...flow, balance, own_transfers: { amount_minor: "5000", count: 2 } }],
  forecast: { currency: "RWF", horizon_days: 30, wallets_counted: 1, opening_minor: "80000", scheduled_end_minor: "80000", estimated_end_minor: "-10000", no_income_end_minor: "-20000", runs_out_in_days: 26, short_wallets: [{ wallet_id: "a", name: "MoMo", in_days: 1 }] },
};
const row = { category: "Stock", amount_minor: "45000", share_bps: 10000, comparison: cmp("45000", "20000", "25000") };
const businessBody = {
  ok: true, workspace_id: "w1", currencies: [{
    ...flow, in_by_category: [{ ...row, category: "Sales", amount_minor: "100000" }], out_by_category: [row],
    balances: { opening_minor: "20000", closing_minor: "80000", wallets_counted: 1, left_out: ["Bank"] },
    weekly: { days: 31, money_in_minor: "22580", money_out_minor: "10161", net_minor: "12419" },
    cash_left: { balance, days: 55, more_than_a_year: false },
  }],
};
const answer = (body: unknown, status = 200) => mockGet.mockResolvedValue({ kind: "response", status, body });

beforeEach(() => {
  resetRouterMock();
  mockGet.mockReset();
  mockSpace = { id: "w1", name: "Kigali Shop", kind: "organization" };
  mockPrivacy.amountsHidden = false;
});

describe("all wallets together", () => {
  it("shows the total, names what is left out, and warns about the short wallet", async () => {
    answer(walletsBody);
    await render(<AllWallets />);
    expect(await screen.findByText("Not counted, balance not known: Bank.")).toBeTruthy();
    expect(screen.getAllByText(/RWF 80,000/).length).toBeGreaterThan(0);
    expect(screen.getByText("Other activity")).toBeTruthy();
    expect(screen.getByText(/may run out in about 26 days/)).toBeTruthy();
    expect(screen.getByText("MoMo may run out in about 1 day on its own.")).toBeTruthy();
  });

  it("hides every amount when amounts are hidden", async () => {
    mockPrivacy.amountsHidden = true;
    answer(walletsBody);
    await render(<AllWallets />);
    await screen.findByText("Other activity");
    expect(screen.queryByText(/\d,\d{3}/)).toBeNull();
  });

  it("asks for the person's own dates, marked as custom, and refuses bad ones", async () => {
    answer(walletsBody);
    await render(<AllWallets />);
    await screen.findByText("Other activity");
    expect(mockGet.mock.calls[0][0]).not.toContain("period=custom");
    await fireEvent.press(screen.getByText("Custom dates"));
    await fireEvent.changeText(screen.getByLabelText("From date"), "2026-13-40");
    await fireEvent.press(screen.getByText("Show these dates"));
    expect(await screen.findByText(/valid dates/)).toBeTruthy();
    const before = mockGet.mock.calls.length;
    await fireEvent.changeText(screen.getByLabelText("From date"), "2026-01-01");
    await fireEvent.changeText(screen.getByLabelText("To date"), "2026-01-31");
    await fireEvent.press(screen.getByText("Show these dates"));
    await waitFor(() => expect(mockGet.mock.calls.length).toBeGreaterThan(before));
    const path = decodeURIComponent(mockGet.mock.calls.at(-1)[0]);
    expect(path).toContain("period=custom");
    expect(path).toContain("from=2025-12-31T22:00:00.000Z");
    expect(path).toContain("to=2026-01-31T22:00:00.000Z");
  });

  it("says when the plan does not include it, with nothing to retry", async () => {
    answer({ ok: false, error: "plan_feature_unavailable" }, 403);
    await render(<AllWallets />);
    expect(await screen.findByText("All wallets together isn't included in this Space's plan.")).toBeTruthy();
    expect(screen.queryByText("Try again")).toBeNull();
  });
});

describe("business cash flow", () => {
  it("shows where money came from and went, and how long cash lasts", async () => {
    answer(businessBody);
    await render(<BusinessCashFlow />);
    expect(await screen.findByText("Sales")).toBeTruthy();
    expect(screen.getByText("Stock")).toBeTruthy();
    expect(screen.getByText(/cover about 55 days/)).toBeTruthy();
    expect(screen.getByText(/no recorded balance: Bank/)).toBeTruthy();
  });

  it("never asks the server from a personal Space", async () => {
    mockSpace = { id: "w1", name: "Me", kind: "personal" };
    await render(<BusinessCashFlow />);
    expect(await screen.findByText("This is for organisation Spaces")).toBeTruthy();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("says so when there is no activity", async () => {
    answer({ ...businessBody, currencies: [] });
    await render(<BusinessCashFlow />);
    expect(await screen.findByText("No activity in this period")).toBeTruthy();
  });
});

describe("parsing", () => {
  it("refuses another Space's answer and a malformed amount", () => {
    expect(parseWalletsView(200, walletsBody, "other").ok).toBe(false);
    expect(parseBusinessView(200, { ...businessBody, currencies: [{ ...businessBody.currencies[0], net_minor: 55000 }] }, "w1").ok).toBe(false);
  });

  it("counts a currency it cannot show", () => {
    const r = parseWalletsView(200, { ...walletsBody, currencies: [...walletsBody.currencies, { currency: "KES" }] }, "w1");
    expect(r.ok && [r.currencies.length, r.skippedCurrencies]).toEqual([1, 1]);
  });

  it("tells a plan refusal apart from missing two-step verification", () => {
    const custom = parseInsightsResponse(403, { ok: false, error: "plan_custom_period_unavailable" });
    expect(!custom.ok && [custom.reason, /own dates/.test(custom.message)]).toEqual(["unavailable", true]);
    const mfa = parseInsightsResponse(403, { ok: false, error: "mfa_required" });
    expect(!mfa.ok && mfa.reason).toBe("mfa_required");
  });
});

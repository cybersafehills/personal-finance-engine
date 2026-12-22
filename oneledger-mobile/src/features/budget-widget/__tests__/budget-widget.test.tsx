import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import LeftToSpend from "@/app/(app)/left-to-spend";
import type { Budget } from "@/features/budgets/types";
import { clearQueryCache } from "@/hooks/query-cache";
import { resetLocaleForTests, setLocale } from "@/i18n";

import { BudgetWidgetSync } from "../BudgetWidgetSync";
import { closeWidget, resetWidgetForTests, writeWidget } from "../native";
import { widgetSnapshot } from "../snapshot";
import { resetBudgetWidgetChoicesForTests } from "../useBudgetWidget";

let mockFile: string | null = null;
let mockAvailable = true;
const mockWrite = jest.fn((json: string) => { mockFile = json; });
jest.mock("expo", () => ({
  ...jest.requireActual("expo"),
  requireOptionalNativeModule: (name: string) => name === "OneLedgerWidget"
    ? { available: () => mockAvailable, read: () => mockFile, write: (json: string) => mockWrite(json), clear: () => { mockFile = null; } } : null,
}));
jest.mock("expo-router", () => ({ ...jest.requireActual("@/test/router-mock"), useIsFocused: () => true }));
let mockUser: string | null = "user-1";
let mockSpace = "space-1";
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => mockUser }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: mockSpace, active: { id: mockSpace, name: "Personal" } }) }));
let mockHidden = false;
let mockPrivacyLoading = false;
jest.mock("@/features/privacy/PrivacyProvider", () => ({ usePrivacy: () => ({ amountsHidden: mockHidden, loading: mockPrivacyLoading }) }));
const mockSaved = new Map<string, string>();
let mockSaveFails = false;
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (k: string) => mockSaved.get(k) ?? null,
  set: async (k: string, v: string) => { if (mockSaveFails) throw new Error("full"); mockSaved.set(k, v); },
  remove: async (k: string) => { if (mockSaveFails) throw new Error("full"); mockSaved.delete(k); },
} }));
const mockBudgets = jest.fn();
const mockWallets = jest.fn();
jest.mock("@/api/mobile-api", () => ({ fetchBudgets: () => mockBudgets(), fetchWallets: () => mockWallets() }));

const allocation = (type: string, targetMinor: number, actualMinor: number) =>
  ({ type, label: type, targetMinor, actualMinor, remainingMinor: targetMinor - actualMinor, percentConsumed: null, projectedMinor: null, status: "healthy" as const });
const budget = (over: Partial<Budget> = {}): Budget => ({
  id: "b1", name: "December", currency: "RWF", periodStart: "2026-12-01", periodEnd: "2026-12-31", elapsedFraction: 0.7, actualIncomeMinor: 0,
  allocations: [allocation("ESSENTIALS", 150_000, 125_000), allocation("WANTS", 60_000, 36_500), allocation("EMERGENCY", 20_000, 0), allocation("INVESTING", 20_000, 4_000)],
  alerts: [], uncategorizedCount: 0, uncategorizedMinor: 0, unmappedCount: 0, unmappedMinor: 0, ...over,
});
const at = new Date("2026-12-22T07:30:00Z");
const file = () => (mockFile ? JSON.parse(mockFile) : null);
const version = Platform.Version;
const ios = (n: string) => Object.defineProperty(Platform, "Version", { configurable: true, get: () => n });

beforeEach(() => {
  jest.useFakeTimers({ now: at, doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
  mockFile = null; mockAvailable = true; mockUser = "user-1"; mockSpace = "space-1"; mockHidden = false; mockPrivacyLoading = false; mockSaveFails = false;
  mockSaved.clear(); mockWrite.mockClear();
  mockBudgets.mockReset().mockResolvedValue({ ok: true, budgets: [budget()] });
  mockWallets.mockReset().mockResolvedValue({ ok: true, wallets: [{ isPrimary: true, currency: "USD" }] });
  resetWidgetForTests(); resetBudgetWidgetChoicesForTests(); clearQueryCache();
  ios("18.1");
});
afterEach(() => {
  jest.useRealTimers();
  Object.defineProperty(Platform, "Version", { configurable: true, get: () => version });
  resetLocaleForTests();
});

describe("what the widget is given", () => {
  it("is the total Home shows, ready to draw", () => {
    expect(widgetSnapshot(budget(), false, at)).toEqual({ lang: "en", state: "ready", figures: {
      currency: "RWF", amount: "84,500", total: "250,000", over: false, left: 0.338,
      endsAt: Date.parse("2026-12-31T22:00:00Z") / 1000, updatedAt: at.getTime() / 1000,
      rows: [
        { name: "Essentials", amount: "25,000", over: false },
        { name: "Wants", amount: "23,500", over: false },
        { name: "Investing", amount: "16,000", over: false },
      ],
    } });
  });

  it("says by how much a budget is over", () => {
    const snap = widgetSnapshot(budget({ currency: "USD", allocations: [allocation("WANTS", 10_000, 12_550)] }), false, at);
    expect(snap).toMatchObject({ figures: { currency: "USD", amount: "25.50", total: "100.00", over: true, left: 0, rows: [{ amount: "25.50", over: true }] } });
  });

  it("writes French figures and names", async () => {
    await act(async () => { await setLocale("fr"); });
    expect(widgetSnapshot(budget(), false, at)).toMatchObject({ lang: "fr", figures: { amount: "84\u00a0500", rows: [{ name: "Essentiels" }, { name: "Envies" }, {}] } });
  });

  it("holds no amount when amounts are hidden or there is no budget", () => {
    expect(widgetSnapshot(budget(), true, at)).toEqual({ lang: "en", state: "hidden" });
    expect(widgetSnapshot(null, false, at)).toEqual({ lang: "en", state: "none" });
    expect(widgetSnapshot(budget({ allocations: [] }), false, at)).toEqual({ lang: "en", state: "none" });
  });
});

describe("keeping it current and private", () => {
  const KEY = "oneledger.budget-widget.user-1.space-1";

  it("shares nothing until it is turned on", async () => {
    await render(<BudgetWidgetSync />);
    await act(async () => {});
    expect(mockBudgets).not.toHaveBeenCalled();
    expect(mockFile).toBeNull();
  });

  it("writes this Space's figure once on", async () => {
    mockSaved.set(KEY, "on");
    await render(<BudgetWidgetSync />);
    await waitFor(() => expect(file()).toMatchObject({ scope: "user-1.space-1", state: "ready", figures: { amount: "84,500" } }));
    expect(mockWallets).not.toHaveBeenCalled();
  });

  it("follows the main wallet's currency when several budgets run", async () => {
    mockSaved.set(KEY, "on");
    mockBudgets.mockResolvedValue({ ok: true, budgets: [budget(), budget({ id: "b2", currency: "USD" })] });
    await render(<BudgetWidgetSync />);
    await waitFor(() => expect(file()).toMatchObject({ figures: { currency: "USD" } }));
  });

  it("keeps the last figure when the budget cannot be loaded", async () => {
    mockSaved.set(KEY, "on");
    mockFile = JSON.stringify({ scope: "user-1.space-1", state: "ready", figures: { amount: "1" } });
    mockBudgets.mockResolvedValue({ ok: false, message: "offline" });
    await render(<BudgetWidgetSync />);
    await act(async () => {});
    expect(mockBudgets).toHaveBeenCalled();
    expect(file()).toMatchObject({ figures: { amount: "1" } });
  });

  it("covers the amount as soon as amounts are hidden", async () => {
    mockSaved.set(KEY, "on");
    const view = await render(<BudgetWidgetSync />);
    await waitFor(() => expect(file()?.state).toBe("ready"));
    mockHidden = true;
    await view.rerender(<BudgetWidgetSync />);
    expect(file()).toEqual({ scope: "user-1.space-1", lang: "en", state: "hidden" });
  });

  it("covers a figure saved earlier when amounts are hidden, even if the budget cannot be loaded", async () => {
    mockSaved.set(KEY, "on");
    mockFile = JSON.stringify({ scope: "user-1.space-1", state: "ready", figures: { amount: "84,500" } });
    mockBudgets.mockResolvedValue({ ok: false, message: "offline" });
    mockHidden = true;
    await render(<BudgetWidgetSync />);
    await waitFor(() => expect(file()).toEqual({ scope: "user-1.space-1", lang: "en", state: "hidden" }));
  });

  it("leaves the saved figure alone while the hide-amounts choice is still being read", async () => {
    mockSaved.set(KEY, "on");
    mockFile = JSON.stringify({ scope: "user-1.space-1", state: "ready", figures: { amount: "84,500" } });
    mockBudgets.mockResolvedValue({ ok: false, message: "offline" });
    mockHidden = true;
    mockPrivacyLoading = true;
    const view = await render(<BudgetWidgetSync />);
    await act(async () => {});
    mockHidden = mockPrivacyLoading = false;
    await view.rerender(<BudgetWidgetSync />);
    expect(file()).toMatchObject({ state: "ready", figures: { amount: "84,500" } });
  });

  it("clears another Space's figure on switching, and starts off there", async () => {
    mockSaved.set(KEY, "on");
    const view = await render(<BudgetWidgetSync />);
    await waitFor(() => expect(file()?.state).toBe("ready"));
    mockSpace = "space-2";
    await view.rerender(<BudgetWidgetSync />);
    await act(async () => {});
    expect(mockFile).toBeNull();
  });

  it("drops an answer that arrives after sign-out", async () => {
    mockSaved.set(KEY, "on");
    let answer: (v: unknown) => void = () => {};
    mockBudgets.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await render(<BudgetWidgetSync />);
    await waitFor(() => expect(mockBudgets).toHaveBeenCalled());
    closeWidget();
    await act(async () => { answer({ ok: true, budgets: [budget()] }); });
    writeWidget("user-1.space-1", { state: "none" });
    expect(mockFile).toBeNull();
  });
});

describe("the Left to spend page", () => {
  it("turns the widget on and off for this Space", async () => {
    await render(<><LeftToSpend /><BudgetWidgetSync /></>);
    const toggle = await screen.findByRole("switch", { name: "Show my budget" });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    await fireEvent(toggle, "valueChange", true);
    await waitFor(() => expect(file()?.state).toBe("ready"));
    expect([...mockSaved.values()]).toEqual(["on"]);
    await fireEvent(screen.getByRole("switch", { name: "Show my budget" }), "valueChange", false);
    await act(async () => {});
    expect(mockFile).toBeNull();
    expect(mockSaved.size).toBe(0);
  });

  it("stays off and says so when the choice cannot be saved", async () => {
    mockSaveFails = true;
    await render(<LeftToSpend />);
    const toggle = await screen.findByRole("switch", { name: "Show my budget" });
    await waitFor(() => expect(toggle).toBeEnabled());
    await fireEvent(toggle, "valueChange", true);
    expect(await screen.findByText("Couldn't save this choice. Try again.")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Show my budget" })).not.toBeChecked();
  });

  it.each([["an older iPhone", () => ios("16.6")], ["a build without the widget", () => { mockAvailable = false; }]])("sends %s back to Settings", async (_, change) => {
    change();
    await render(<LeftToSpend />);
    expect(screen.getByText("Redirect to /settings")).toBeTruthy();
  });
});

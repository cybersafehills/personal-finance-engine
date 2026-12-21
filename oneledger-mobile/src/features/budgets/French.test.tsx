import { render, screen } from "@testing-library/react-native";

import SaveOn from "@/app/(app)/save-on";
import Budgets from "@/app/(app)/budgets";
import { resetLocaleForTests, setLocale } from "@/i18n/store";

import { bearerText, serverDates } from "@/features/bills/server-words";

import { alertText } from "./words";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/budgets/budget-lifecycle", () => ({ loadDraftBudgets: async () => [] }));
jest.mock("@/features/budgets/allocation-editor", () => ({ canEditAllocations: async () => false }));
jest.mock("@/features/auth/SessionProvider", () => ({
  useSessionUserId: () => "u1",
  useSession: () => ({ session: { user: { id: "u1" } } }),
}));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "space-a" }) }));
jest.mock("@/api/mobile-api", () => ({
  fetchBudgets: async () => ({
    ok: true,
    budgets: [{
      id: "b1", name: "Novembre", currency: "RWF", periodStart: "2026-11-01", periodEnd: "2026-11-30",
      elapsedFraction: 0.5, actualIncomeMinor: 300000,
      allocations: [{ type: "ESSENTIALS", label: "Essentials", targetMinor: 100000, actualMinor: 120000, remainingMinor: -20000, percentConsumed: 120, projectedMinor: null, status: "exceeded" }],
      alerts: [{ id: "allocation-exceeded-ESSENTIALS", severity: "warning", message: "Essentials exceeded its target: 120,000 RWF of 100,000 RWF." }],
      uncategorizedCount: 0, uncategorizedMinor: 0, unmappedCount: 0, unmappedMinor: 0,
    }],
  }),
  fetchSaveOnPrefs: async () => ({ ok: true, preferences: { feeSavingEnabled: false, threshold: "balanced" }, levels: {} }),
  saveSaveOnPrefs: jest.fn(),
}));

beforeEach(() => setLocale("fr", { persist: false }));
afterEach(() => resetLocaleForTests());

describe("planning screens in French", () => {
  it("shows the budget, translating the server's allocation names and alerts", async () => {
    await render(<Budgets />);
    expect(await screen.findByText("Novembre")).toBeTruthy();
    expect(screen.getByText("1er nov. – 30 nov. · 50\u00a0% de la période écoulée")).toBeTruthy();
    expect(screen.getByText("Essentiels")).toBeTruthy();
    expect(screen.getByText("Essentiels a dépassé son montant\u00a0: 120\u00a0000\u00a0RWF sur 100\u00a0000\u00a0RWF.")).toBeTruthy();
  });

  it("shows Save On", async () => {
    await render(<SaveOn />);
    expect(await screen.findByText("Activer Save On")).toBeTruthy();
    expect(screen.getByText("Gardez davantage sur chaque envoi")).toBeTruthy();
  });

  it("translates sentences and dates that arrive already written", () => {
    expect(bearerText("That statement isn't available yet.", "statement")).toBe("Pas encore disponible\u00a0: ce relevé.");
    expect(serverDates("Monday, August 24, 2026 at 02:03 PM")).toBe("lundi 24 août 2026 à 14:03");
  });

  it("leaves an alert it does not recognise as the server wrote it", () => {
    expect(alertText({ id: "something-new", severity: "info", message: "New alert." })).toBe("New alert.");
  });
});

import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

import Credits from "@/app/(app)/credits";
import { resetLocaleForTests, setLocale } from "@/i18n";

const mockSummary = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1", active: { name: "Personal" } }) }));
jest.mock("@/api/mobile-api", () => ({ fetchCreditSummary: () => mockSummary() }));
let mockPacks: unknown = null;
jest.mock("@/features/credits/AppleCreditsSession", () => ({
  useCreditPackStore: () => mockPacks,
  usePacks: (s: { packs(): unknown[] } | null) => s?.packs() ?? [],
}));
Platform.OS = "ios";

const summary = {
  enabled: true, balance: 25, purchased: 10,
  byOrigin: [{ origin: "promotional", label: "Earned rewards", credits: 15 }],
  expiring: [{ origin: "promotional", label: "Earned rewards", credits: 15, expiresAt: "2027-03-01T00:00:00Z" }],
  services: [{ service: "pdf_statement", label: "Standard PDF statement", creditCost: 5, enabled: true }],
  activity: [{ id: 7, createdAt: "2026-12-18T10:00:00Z", entryType: "grant", amount: 15, origin: "promotional", service: null, byStaff: false, note: null }],
};

beforeEach(() => { mockSummary.mockReset(); mockPacks = null; });

it("shows the balance, purchased apart from expiring rewards, prices and history", async () => {
  mockSummary.mockResolvedValue({ ok: true, summary });
  await render(<Credits />);
  expect(await screen.findByText("25 credits")).toBeTruthy();
  expect(screen.getByText("Purchased · never expire")).toBeTruthy();
  expect(screen.getByText("15 credits (earned rewards) expire on 1 March 2027.")).toBeTruthy();
  expect(screen.getByText("Standard PDF statement")).toBeTruthy();
  expect(screen.getByText("Added · Earned rewards")).toBeTruthy();
  expect(screen.getByText("+15")).toBeTruthy();
});

it("says when credits are off, without offering a retry", async () => {
  mockSummary.mockResolvedValue({ ok: false, message: "Credits aren't available right now.", reason: "unavailable" });
  await render(<Credits />);
  expect(await screen.findByText("Credits aren't available right now.")).toBeTruthy();
  expect(screen.queryByText("Try again")).toBeNull();
});

describe("Buy credits", () => {
  const packStore = { refresh: jest.fn(async () => {}), packs: jest.fn(() => [] as unknown[]), buy: jest.fn(), processUnfinished: jest.fn(), onTransaction: jest.fn(), subscribe: jest.fn(() => () => {}) };
  beforeEach(() => { mockPacks = packStore; packStore.packs.mockReturnValue([]); packStore.buy.mockReset(); mockSummary.mockResolvedValue({ ok: true, summary }); });

  it("is hidden when no pack is on sale", async () => {
    await render(<Credits />);
    await screen.findByText("25 credits");
    expect(screen.queryByText("Buy credits")).toBeNull();
  });

  it("lists packs with Apple's price and re-reads the balance after a purchase", async () => {
    packStore.packs.mockReturnValue([{ productId: "p50", credits: 50, label: "50 credits", displayPrice: "$4.99" }]);
    packStore.buy.mockResolvedValue({ status: "added", credits: 50, message: "50 credits were added." });
    await render(<Credits />);
    await fireEvent.press(await screen.findByText("50 credits · $4.99"));
    expect(await screen.findByText("50 credits were added.")).toBeTruthy();
    expect(packStore.buy).toHaveBeenCalledWith("p50");
    expect(mockSummary.mock.calls.length).toBeGreaterThan(1);
  });
});

describe("in French", () => {
  afterEach(() => resetLocaleForTests());
  it("shows the Credits screen in French", async () => {
    setLocale("fr", { persist: false });
    mockSummary.mockResolvedValue({ ok: true, summary });
    await render(<Credits />);
    expect(await screen.findByText("25\u00a0crédits")).toBeTruthy();
    expect(screen.getByText("Crédits")).toBeTruthy();
    expect(screen.getByText("Achetés · n'expirent jamais")).toBeTruthy();
    expect(screen.getByText("15\u00a0crédits (récompenses obtenues) expirent le 1er mars 2027.")).toBeTruthy();
    expect(screen.getByText("Relevé PDF standard")).toBeTruthy();
    expect(screen.getByText("Ajoutés · Récompenses obtenues")).toBeTruthy();
  });
});

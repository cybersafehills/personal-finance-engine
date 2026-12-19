import { render, screen } from "@testing-library/react-native";

import Credits from "@/app/(app)/credits";

const mockSummary = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1", active: { name: "Personal" } }) }));
jest.mock("@/api/mobile-api", () => ({ fetchCreditSummary: () => mockSummary() }));

const summary = {
  enabled: true, balance: 25, purchased: 10,
  byOrigin: [{ origin: "promotional", label: "Earned rewards", credits: 15 }],
  expiring: [{ origin: "promotional", label: "Earned rewards", credits: 15, expiresAt: "2027-03-01T00:00:00Z" }],
  services: [{ service: "pdf_statement", label: "Standard PDF statement", creditCost: 5, enabled: true }],
  activity: [{ id: 7, createdAt: "2026-12-18T10:00:00Z", entryType: "grant", amount: 15, origin: "promotional", service: null, byStaff: false, note: null }],
};

beforeEach(() => mockSummary.mockReset());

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

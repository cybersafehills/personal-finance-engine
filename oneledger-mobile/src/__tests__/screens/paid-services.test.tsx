import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import AiAssessment from "@/app/(app)/ai-assessment";
import LenderSummary from "@/app/(app)/lender-summary";

const mockQuote = jest.fn(), mockList = jest.fn(), mockCreate = jest.fn(), mockDoc = jest.fn();
const mockAssessments = jest.fn(), mockAssess = jest.fn(), mockSave = jest.fn();
let mockUuid = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockUuid).padStart(12, "0")}` }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "w1", active: { name: "Personal" } }) }));
jest.mock("@/features/account/save-export", () => ({ saveBase64File: (...a: unknown[]) => mockSave(...a) }));
jest.mock("@/api/mobile-api", () => ({
  fetchCreditQuote: (s: string) => mockQuote(s),
  fetchLenderSummaries: () => mockList(),
  createLenderSummary: (m: number, t: string) => mockCreate(m, t),
  fetchLenderSummaryDocument: (id: string) => mockDoc(id),
  fetchAiAssessments: () => mockAssessments(),
  createAiAssessment: (t: string) => mockAssess(t),
}));

const payable = { ok: true, quote: {}, description: "Costs 15 credits. You have 40 credits.", payable: true };
const notAvailable = { ok: true, quote: null, description: "This isn't available yet.", payable: false };
const summary = { id: "ls1", months: 6, periodStart: "2026-06-01", periodEnd: "2026-11-30", createdAt: "2026-12-18T09:00:00Z" };

beforeEach(() => {
  [mockQuote, mockList, mockCreate, mockDoc, mockAssessments, mockAssess, mockSave].forEach((m) => m.mockReset());
  mockQuote.mockResolvedValue(payable);
  mockList.mockResolvedValue({ ok: true, summaries: [] });
  mockAssessments.mockResolvedValue({ ok: true, assessments: [], disclaimer: "Written by AI from the transactions recorded in this Space. It only repeats figures from your records and is not financial advice." });
  mockSave.mockResolvedValue(true);
});

describe("Lender summary", () => {
  it("keeps Confirm disabled while the service isn't available", async () => {
    mockQuote.mockResolvedValue(notAvailable);
    await render(<LenderSummary />);
    await screen.findByText("This isn't available yet.");
    await fireEvent.press(screen.getByText("Create lender summary"));
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockQuote).toHaveBeenCalledWith("specialized_report");
  });

  it("reuses the token only after no response, and a new one after a finished refusal or a new period", async () => {
    await render(<LenderSummary />);
    await screen.findByText("Costs 15 credits. You have 40 credits.");
    mockCreate.mockResolvedValueOnce({ ok: false, message: "We didn't hear back.", noResponse: true });
    await fireEvent.press(screen.getByText("Create lender summary"));
    await screen.findByText("We didn't hear back.");
    mockCreate.mockResolvedValueOnce({ ok: false, message: "Needs 15 credits. You have 3 credits.", noResponse: false });
    await fireEvent.press(screen.getByText("Create lender summary"));
    await screen.findByText("Needs 15 credits. You have 3 credits.");
    mockCreate.mockResolvedValueOnce({ ok: false, message: "Refused again.", noResponse: false });
    await fireEvent.press(screen.getByText("Create lender summary"));
    await screen.findByText("Refused again.");
    mockCreate.mockResolvedValueOnce({ ok: false, message: "Lost again.", noResponse: true });
    await fireEvent.press(screen.getByRole("radio", { name: "12 months" }));
    await fireEvent.press(screen.getByText("Create lender summary"));
    await screen.findByText("Lost again.");
    // No answer on 12 months would keep the token, but a different period is a different request.
    mockCreate.mockResolvedValueOnce({ ok: false, message: "Lost on 3.", noResponse: true });
    await fireEvent.press(screen.getByRole("radio", { name: "3 months" }));
    await fireEvent.press(screen.getByText("Create lender summary"));
    await screen.findByText("Lost on 3.");

    const tokens = mockCreate.mock.calls.map((c) => c[1] as string);
    expect(tokens.every((t) => typeof t === "string" && t.length === 36)).toBe(true);
    expect(tokens[1]).toBe(tokens[0]);
    expect(tokens[2]).not.toBe(tokens[1]);
    expect(tokens[3]).not.toBe(tokens[2]);
    expect(tokens[4]).not.toBe(tokens[3]);
    expect(mockCreate.mock.calls.map((c) => c[0])).toEqual([6, 6, 6, 12, 3]);
  });

  it("offers the new PDF and saves it from the past list", async () => {
    mockCreate.mockResolvedValue({ ok: true, value: { id: "ls1", deduped: false } });
    await render(<LenderSummary />);
    await screen.findByText("Costs 15 credits. You have 40 credits.");
    mockList.mockResolvedValue({ ok: true, summaries: [summary] });
    await fireEvent.press(screen.getByText("Create lender summary"));
    await screen.findByText("Your summary is ready");
    await waitFor(() => expect(screen.getAllByText("Jun 2026 – Nov 2026 · 6 months").length).toBeGreaterThan(0));
    mockDoc.mockResolvedValue({ ok: true, filename: "OneLedger-Lender-Summary.pdf", base64: "JVBERi0xLjQK" });
    await fireEvent.press(screen.getAllByText("Download PDF")[0]);
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith("OneLedger-Lender-Summary.pdf", "JVBERi0xLjQK", "application/pdf"));
    expect(mockDoc).toHaveBeenCalledWith("ls1");
    await screen.findByText("The PDF was saved or shared.");
    expect(screen.getByText(/not a bank statement/)).toBeTruthy();
  });
});

describe("AI assessment", () => {
  it("shows the disclaimer and the household refusal", async () => {
    mockAssess.mockResolvedValue({ ok: false, message: "AI assessments aren't available for shared household Spaces yet.", noResponse: false });
    await render(<AiAssessment />);
    await screen.findByText(/not financial advice\.$/);
    expect(mockQuote).toHaveBeenCalledWith("ai_assessment");
    await screen.findByText("Costs 15 credits. You have 40 credits.");
    await fireEvent.press(screen.getByRole("button", { name: "Assess my finances" }));
    await screen.findByText("AI assessments aren't available for shared household Spaces yet.");
  });

  it("shows the delivered assessment", async () => {
    mockAssess.mockResolvedValue({ ok: true, value: { duplicate: false, disclaimer: "d", assessment: { id: "a1", createdAt: "2026-12-18T09:00:00Z", periodStart: "2026-11-19", periodEnd: "2026-12-18", headline: "Spending was lower than income.", observations: ["Income was RWF 400,000."] } } });
    await render(<AiAssessment />);
    await screen.findByText("Costs 15 credits. You have 40 credits.");
    await fireEvent.press(screen.getByRole("button", { name: "Assess my finances" }));
    await screen.findByText("Spending was lower than income.");
    expect(screen.getByText("19 Nov – 18 Dec 2026")).toBeTruthy();
  });
});

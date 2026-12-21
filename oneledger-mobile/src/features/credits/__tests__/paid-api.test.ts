import { createAiAssessment, createLenderSummary, fetchCreditQuote } from "@/api/mobile-api";

import { tokenAfter } from "../attempt";

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock("@/api/bearer", () => ({
  ...jest.requireActual("@/api/bearer"),
  bearerGet: (...args: unknown[]) => mockGet(...args),
  bearerPost: (...args: unknown[]) => mockPost(...args),
}));

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
});

it("asks for the quote of the named service only", async () => {
  mockGet.mockResolvedValue({ kind: "response", status: 200, body: { ok: true, quote: null, description: "This isn't available yet." } });
  expect(await fetchCreditQuote("ai_assessment")).toEqual({ ok: true, quote: null, description: "This isn't available yet.", payable: false });
  expect(mockGet).toHaveBeenCalledWith("/api/mobile/credits/quote?service=ai_assessment");
});

it("retries a lender summary with the same token after no response, and a new one after a refusal", async () => {
  const mint = jest.fn(() => T2);
  mockPost.mockResolvedValueOnce({ kind: "network" });
  const first = await createLenderSummary(6, T1);
  expect(mockPost.mock.calls[0].slice(0, 2)).toEqual(["/api/mobile/lender-summaries", { months: 6, clientToken: T1 }]);
  expect(mockPost.mock.calls[0][2]).toBeInstanceOf(AbortSignal);
  const second = tokenAfter(first, T1, mint);
  expect(second).toBe(T1);

  mockPost.mockResolvedValueOnce({ kind: "response", status: 200, body: { ok: true, result: { ok: false, kind: "credits", message: "This isn't available yet." } } });
  const refused = await createLenderSummary(6, second);
  expect(mockPost.mock.calls[1][1]).toEqual({ months: 6, clientToken: T1 });
  expect(refused).toEqual({ ok: false, message: "This isn't available yet.", noResponse: false });
  expect(tokenAfter(refused, second, mint)).toBe(T2);
});

it("sends only the client token for an assessment and shows the household refusal", async () => {
  const message = "AI assessments aren't available for shared household Spaces yet.";
  mockPost.mockResolvedValue({ kind: "response", status: 200, body: { ok: true, result: { ok: false, message } } });
  expect(await createAiAssessment(T1)).toEqual({ ok: false, message, noResponse: false });
  expect(mockPost.mock.calls[0].slice(0, 2)).toEqual(["/api/mobile/ai-assessments", { clientToken: T1 }]);
});

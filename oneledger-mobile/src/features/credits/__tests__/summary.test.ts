import { activityLabel, parseCreditSummary, parseCreditSummaryResponse, signedAmount, statementCost } from "../summary";

const raw = {
  enabled: true,
  balance: 65,
  byOrigin: { purchased: 40, promotional: 15, referral: 10, subscription: 0 },
  nextExpiry: { credits: 15, expiresAt: "2027-03-01T00:00:00Z" },
  services: [
    { service: "pdf_statement", label: "Standard PDF statement", creditCost: 5, enabled: true },
    { service: "ai_assessment", label: "AI financial assessment", creditCost: 20, enabled: false },
  ],
  activity: [
    { id: 3, createdAt: "2026-12-18T10:00:00Z", entryType: "reserve", amount: -5, origin: "promotional", service: "pdf_statement", byStaff: null, note: null },
    { id: 2, createdAt: "2026-12-17T10:00:00Z", entryType: "grant", amount: 10, origin: "promotional", service: null, byStaff: null, note: "Welcome credits" },
    { id: 1, createdAt: "2026-12-16T10:00:00Z", entryType: "adjust", amount: 40, origin: "administrative", service: null, byStaff: "OneLedger", note: "Goodwill" },
    { id: "bad", amount: 1 },
  ],
};
const expiring = [
  { origin: "promotional", credits: 15, expiresAt: "2027-03-01T00:00:00Z" },
  { origin: "purchased", credits: 40, expiresAt: "2027-03-01T00:00:00Z" },
];

describe("credit summary", () => {
  it("keeps purchased credits apart (never expire) and lists only rewards as expiring", () => {
    const s = parseCreditSummary(raw, expiring)!;
    expect(s.balance).toBe(65);
    expect(s.purchased).toBe(40);
    expect(s.byOrigin).toEqual([
      { origin: "promotional", label: "Earned rewards", credits: 15 },
      { origin: "referral", label: "Referral rewards", credits: 10 },
    ]);
    expect(s.expiring).toEqual([{ origin: "promotional", label: "Earned rewards", credits: 15, expiresAt: "2027-03-01T00:00:00Z" }]);
    expect(s.activity.map((a) => a.id)).toEqual([3, 2, 1]);
  });

  it("labels ledger entries in plain words", () => {
    const s = parseCreditSummary(raw, [])!;
    expect(activityLabel(s.activity[0], s.services)).toBe("Held for Standard PDF statement");
    expect(activityLabel(s.activity[1], s.services)).toBe("Added · Earned rewards");
    expect(activityLabel(s.activity[2], s.services)).toBe("Adjusted by OneLedger");
    expect(signedAmount(10)).toBe("+10");
    expect(signedAmount(-5)).toBe("-5");
  });

  it("an unreadable answer is an error, never a zero balance", () => {
    expect(parseCreditSummaryResponse(200, { ok: true, summary: { balance: "65" } })).toMatchObject({ ok: false, reason: "failed" });
    expect(parseCreditSummaryResponse(404, { ok: false })).toMatchObject({ ok: false, reason: "unavailable" });
    expect(parseCreditSummaryResponse(500, null)).toMatchObject({ ok: false, reason: "failed" });
    expect(parseCreditSummaryResponse(200, { ok: true, summary: raw, expiring })).toMatchObject({ ok: true });
  });
});

describe("statement price rule", () => {
  const q = (funding: string, enabled = true) => ({
    ok: true as const, payable: false, description: "",
    quote: { service: "pdf_statement" as const, label: "PDF", enabled, plan: "free", funding: funding as never, creditCost: 5, balance: 2, allowanceIncluded: null, allowanceUsed: 0, periodResetsAt: "" },
  });
  it("never blocks without a live quote (credits off, error, older server)", () => {
    expect(statementCost(null)).toEqual({ line: null, blocked: false });
    expect(statementCost({ ok: false, message: "x" })).toEqual({ line: null, blocked: false });
    expect(statementCost({ ok: true, quote: null, description: "This isn't available yet.", payable: false })).toEqual({ line: null, blocked: false });
    expect(statementCost(q("unavailable", false))).toEqual({ line: null, blocked: false });
  });
  it("shows the price and blocks only when credits are on and it can't be paid", () => {
    expect(statementCost(q("included"))).toEqual({ line: "Included in your plan. No credits are used.", blocked: false });
    expect(statementCost(q("insufficient"))).toEqual({ line: "Needs 5 credits. You have 2 credits.", blocked: true });
    expect(statementCost(q("unavailable")).blocked).toBe(true);
  });
});

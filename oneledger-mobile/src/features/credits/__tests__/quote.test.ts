import { parseAppQuote, parseQuoteResponse } from "../quote";

const quote = {
  service: "specialized_report", label: "Lender summary", enabled: true, plan: "free", funding: "credits",
  creditCost: 15, balance: 40, allowanceIncluded: null, allowanceUsed: 0, periodResetsAt: "2027-01-01T00:00:00Z",
};
const ok = (q: unknown, description = "Costs 15 credits. You have 40 credits.") => ({ ok: true, quote: q, description });

describe("parseAppQuote", () => {
  it("reads the camelCase quote the route sends, keeping the cost", () => {
    expect(parseAppQuote(quote)).toEqual(quote);
  });

  it("refuses the database's snake_case shape or malformed fields instead of guessing a price", () => {
    expect(parseAppQuote({ ...quote, creditCost: undefined, credit_cost: 15 })).toBeNull();
    expect(parseAppQuote({ ...quote, service: "transactions" })).toBeNull();
    expect(parseAppQuote({ ...quote, funding: "free_money" })).toBeNull();
    expect(parseAppQuote({ ...quote, balance: "40" })).toBeNull();
    expect(parseAppQuote(null)).toBeNull();
  });
});

describe("parseQuoteResponse", () => {
  it("is payable with credits, the plan or the allowance", () => {
    for (const funding of ["credits", "included", "allowance"]) {
      expect(parseQuoteResponse(200, ok({ ...quote, funding }), "specialized_report")).toMatchObject({ ok: true, payable: true });
    }
    expect(parseQuoteResponse(200, ok(quote), "specialized_report")).toMatchObject({ description: "Costs 15 credits. You have 40 credits." });
  });

  it("shows the shortfall but keeps Confirm disabled when the balance is too low", () => {
    const r = parseQuoteResponse(200, ok({ ...quote, funding: "insufficient", balance: 3 }, "Needs 15 credits. You have 3 credits."), "specialized_report");
    expect(r).toEqual(expect.objectContaining({ ok: true, payable: false, description: "Needs 15 credits. You have 3 credits." }));
  });

  it("is not available with no quote (credits off), a disabled service or no way to pay", () => {
    for (const q of [null, { ...quote, enabled: false }, { ...quote, funding: "unavailable" }]) {
      const r = parseQuoteResponse(200, ok(q, "This isn't available yet."), "specialized_report");
      expect(r).toMatchObject({ ok: true, payable: false, description: "This isn't available yet." });
    }
  });

  it("never shows another service's price as this one's", () => {
    const r = parseQuoteResponse(200, ok({ ...quote, service: "ai_assessment" }), "specialized_report");
    expect(r).toMatchObject({ ok: true, quote: null, payable: false, description: "This isn't available yet." });
  });

  it("is a failure (never payable) for anything else", () => {
    expect(parseQuoteResponse(200, { ok: false }, "ai_assessment").ok).toBe(false);
    expect(parseQuoteResponse(500, { ok: false, error: "server_error" }, "ai_assessment").ok).toBe(false);
  });
});

import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  groupExpiring,
  creditErrorMessage,
  describeQuote,
  isQuotePayable,
  parseAppQuoteService,
  parseQuote,
  plural,
  quoteDescription,
} from "../../shared/credits.ts";

const base = {
  service: "pdf_statement", label: "PDF statement", enabled: true, plan: "free", funding: "credits",
  credit_cost: 10, balance: 25, allowance_included: null, allowance_used: 0, period_resets_at: "2027-01-01T00:00:00Z",
};

Deno.test("a quote states the cost and the balance before anything is charged", () => {
  const q = parseQuote(base)!;
  assertEquals(describeQuote(q), "Costs 10 credits. You have 25 credits.");
  assertEquals(describeQuote(parseQuote({ ...base, funding: "insufficient", balance: 1 })!), "Needs 10 credits. You have 1 credit.");
  assertEquals(describeQuote(parseQuote({ ...base, funding: "included" })!), "Included in your plan. No credits are used.");
  assertEquals(describeQuote(parseQuote({ ...base, funding: "allowance", credit_cost: 1, allowance_included: 3, allowance_used: 1 })!), "Uses 1 of your 2 plan credits left this month.");
});

Deno.test("an unknown or malformed quote is refused, and an unknown funding is unavailable", () => {
  assertEquals(parseQuote(null), null);
  assertEquals(parseQuote({ ...base, service: "transactions" }), null);
  assertEquals(parseQuote({ ...base, funding: "free_money" })!.funding, "unavailable");
});

Deno.test("credit errors are plain words and never database text", () => {
  assertEquals(creditErrorMessage("ERROR: insufficient_credits (P0001)"), "You don't have enough credits for this.");
  const unknown = creditErrorMessage('relation "credit_lots" does not exist');
  assert(!unknown.includes("credit_lots"));
  assert(unknown.includes("Nothing was charged"));
  assertEquals(plural(1), "1 credit");
});

Deno.test("the app's quote line: not available unless a live quote can be described", () => {
  assertEquals(quoteDescription(null), "This isn't available yet.");
  assertEquals(quoteDescription(parseQuote({ ...base, enabled: false })!), "This isn't available yet.");
  assertEquals(quoteDescription(parseQuote({ ...base, funding: "unavailable" })!), "This isn't available yet.");
  assertEquals(quoteDescription(parseQuote(base)!), "Costs 10 credits. You have 25 credits.");
  assertEquals(quoteDescription(parseQuote({ ...base, funding: "insufficient", balance: 1 })!), "Needs 10 credits. You have 1 credit.");
});

Deno.test("only an enabled quote that something covers can be confirmed", () => {
  assertEquals(isQuotePayable(null), false);
  assertEquals(isQuotePayable(parseQuote({ ...base, enabled: false })!), false);
  assertEquals(isQuotePayable(parseQuote({ ...base, funding: "insufficient" })!), false);
  assertEquals(isQuotePayable(parseQuote({ ...base, funding: "unavailable" })!), false);
  for (const funding of ["credits", "included", "allowance"]) {
    assertEquals(isQuotePayable(parseQuote({ ...base, funding })!), true);
  }
});

Deno.test("the app may only ask for the statement, lender summary and AI assessment quotes", () => {
  assertEquals(parseAppQuoteService("specialized_report"), "specialized_report");
  assertEquals(parseAppQuoteService("ai_assessment"), "ai_assessment");
  // Statements are quoted so the app shows the price before Generate (they still run free while credits are off).
  assertEquals(parseAppQuoteService("pdf_statement"), "pdf_statement");
  assertEquals(parseAppQuoteService("csv_export"), null);
  assertEquals(parseAppQuoteService(null), null);
  assertEquals(parseAppQuoteService(["ai_assessment"]), null);
});

Deno.test("expiring credits are grouped by origin and expiry; purchased and spent lots are left out", () => {
  const at = "2027-03-01T00:00:00Z", later = "2027-06-01T00:00:00Z";
  assertEquals(groupExpiring([
    { origin: "promotional", remaining: 10, expires_at: at },
    { origin: "promotional", remaining: 5, expires_at: at },
    { origin: "referral", remaining: 25, expires_at: later },
    { origin: "promotional", remaining: 0, expires_at: later },
    { origin: "purchased", remaining: 50, expires_at: null },
  ]), [
    { origin: "promotional", credits: 15, expiresAt: at },
    { origin: "referral", credits: 25, expiresAt: later },
  ]);
});

import { assert, assertEquals } from "jsr:@std/assert@1";
import { creditErrorMessage, describeQuote, parseQuote, plural } from "../../shared/credits.ts";

const base = {
  service: "pdf_statement", label: "PDF statement", enabled: true, plan: "free", funding: "credits",
  credit_cost: 10, balance: 25, allowance_included: null, allowance_used: 0, period_resets_at: "2027-01-01T00:00:00Z",
};

Deno.test("a quote states the cost and the balance before anything is charged", () => {
  const q = parseQuote(base)!;
  assertEquals(describeQuote(q), "Costs 10 credits. You have 25 credits.");
  assertEquals(describeQuote(parseQuote({ ...base, funding: "insufficient", balance: 1 })!), "Needs 10 credits. You have 1 credit.");
  assertEquals(describeQuote(parseQuote({ ...base, funding: "included" })!), "Included in your plan. No credits are used.");
  assertEquals(describeQuote(parseQuote({ ...base, funding: "allowance", allowance_included: 3, allowance_used: 1 })!), "Uses 1 of your 2 remaining this month. No credits are used.");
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

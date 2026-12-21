import { failureForStatus } from "@/api/bearer";
import { getMessages } from "@/i18n";

import {
  CREDIT_SERVICES,
  isQuotePayable,
  type AppQuoteService,
  type CreditFunding,
  type CreditQuote,
  type CreditService,
} from "../../../../web/shared/credits";
import { quoteLine } from "./words";

// GET /api/mobile/credits/quote?service=... answers {ok, quote: CreditQuote | null, description}.
// The quote arrives already in camelCase (the server parsed the database's snake_case), so it is
// read here field by field; web/shared/credits.ts parseQuote is for the database shape and would
// silently lose the cost. Confirm is only offered when isQuotePayable says so, the same rule the
// web uses: anything unreadable counts as "not available".

export type { AppQuoteService };

export type QuoteResult =
  | { ok: true; quote: CreditQuote | null; description: string; payable: boolean }
  | { ok: false; message: string };

const FUNDINGS: readonly CreditFunding[] = ["included", "allowance", "credits", "insufficient", "unavailable"];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

/** A camelCase quote from the app's quote route; null for anything malformed. */
export function parseAppQuote(raw: unknown): CreditQuote | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.service !== "string" || !(CREDIT_SERVICES as readonly string[]).includes(raw.service)) return null;
  if (typeof raw.enabled !== "boolean" || !FUNDINGS.includes(raw.funding as CreditFunding)) return null;
  if (!(raw.creditCost === null || count(raw.creditCost)) || !count(raw.balance)) return null;
  return {
    service: raw.service as CreditService,
    label: typeof raw.label === "string" ? raw.label : raw.service,
    enabled: raw.enabled,
    plan: typeof raw.plan === "string" ? raw.plan : "free",
    funding: raw.funding as CreditFunding,
    creditCost: raw.creditCost as number | null,
    balance: raw.balance as number,
    allowanceIncluded: count(raw.allowanceIncluded) ? raw.allowanceIncluded : null,
    allowanceUsed: count(raw.allowanceUsed) ? raw.allowanceUsed : 0,
    periodResetsAt: typeof raw.periodResetsAt === "string" ? raw.periodResetsAt : "",
  };
}

export function parseQuoteResponse(status: number, body: unknown, service: AppQuoteService): QuoteResult {
  if (status === 200 && isRecord(body) && body.ok === true) {
    const quote = body.quote === null ? null : parseAppQuote(body.quote);
    // A quote for another service than the one asked for is never shown as this one's price.
    const usable = quote !== null && quote.service === service ? quote : null;
    const payable = isQuotePayable(usable);
    // Worded here from the quote, in the person's language (the server's description is English).
    // The same rule as web/shared/credits.ts quoteDescription.
    const description = usable && usable.enabled && usable.funding !== "unavailable"
      ? quoteLine(usable)
      : getMessages().paid.common.notAvailableYet;
    return { ok: true, quote: usable, description, payable };
  }
  if (status === 200) return { ok: false, message: getMessages().paid.common.notAvailableYet };
  return { ok: false, message: failureForStatus(status, "The price").message };
}

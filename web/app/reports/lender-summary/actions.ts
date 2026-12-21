"use server";

import { revalidatePath } from "next/cache";
import { isLenderSummaryEnabled } from "../../../lib/lender-summary-flag";
import {
  createLenderSummaryWithCredits,
  getLenderSummaryQuote,
  type LenderSummaryOutcome,
} from "../../../lib/lender-summary";
import type { CreditQuote } from "../../../shared/credits";

// Thin "use server" wrappers over lib/lender-summary.ts. Every action re-checks the runtime flag
// (the page is already gated; this is defence in depth). Authorization, validation and the credit
// charge all live in the library.

/** What a new lender summary would cost in the active Space. Null while credits are off. */
export async function lenderSummaryQuoteAction(): Promise<CreditQuote | null> {
  if (!isLenderSummaryEnabled()) return null;
  return getLenderSummaryQuote();
}

export async function createLenderSummaryAction(
  months: number,
  clientToken: string,
): Promise<LenderSummaryOutcome> {
  if (!isLenderSummaryEnabled()) {
    return { ok: false, kind: "unavailable", message: "Lender summaries aren't available right now." };
  }
  const result = await createLenderSummaryWithCredits({ months, clientToken });
  if (result.ok) revalidatePath("/reports/lender-summary");
  return result;
}

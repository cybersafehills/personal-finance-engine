import { NextRequest } from "next/server";

import { getMyCreditSummary, getMyExpiringCredits, isCreditsEnabled } from "../../../../lib/credits/server";
import { MobileApiError, mobileGet, mobileOptions } from "../../../../lib/mobile-request";

// GET /api/mobile/credits - the signed-in person's OneLedger Credits: balance, balance by origin,
// credits that will expire (soonest first; purchased credits never expire), prices, and the latest
// 100 ledger entries. Read under the person's own session (my_credit_summary and RLS on
// credit_lots), so it can only ever show the caller's own credits. Credits belong to a person, not
// a Space, so X-Workspace-Id does not change the answer. 404 while CREDITS_ENABLED is off, the same
// switch that hides Settings -> Credits on the web.

export const OPTIONS = mobileOptions;

export function GET(request: NextRequest) {
  return mobileGet(request, "credits-summary", async () => {
    if (!isCreditsEnabled()) throw new MobileApiError(404, "unavailable", "Credits aren't available right now.");
    const [summary, expiring] = await Promise.all([getMyCreditSummary(), getMyExpiringCredits()]);
    if (!summary) throw new MobileApiError(503, "unavailable", "Your credits can't be shown right now. Please try again later.");
    return { summary, expiring: expiring ?? [] };
  });
}

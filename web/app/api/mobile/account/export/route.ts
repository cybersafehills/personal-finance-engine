import { NextRequest } from "next/server";

import { assembleAccountDataExport } from "../../../../../lib/account-data";
import { MobileApiError, mobileGet, mobileOptions } from "../../../../../lib/mobile-request";

// GET /api/mobile/account/export - the same bundle as the web's "Export my
// data": only rows the caller can already read under RLS. Never plan-gated and
// not behind the deletion switch. Second factor required when the account has
// one; never logged or cached.

export const OPTIONS = mobileOptions;

export function GET(request: NextRequest) {
  return mobileGet(request, "account-export", async () => {
    const data = await assembleAccountDataExport();
    if (!data) throw new MobileApiError(403, "unauthorized", "Please sign in again.");
    return {
      filename: `oneledger-data-export-${data.exportedAt.slice(0, 10)}.json`,
      data,
    };
  });
}

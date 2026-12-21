import { NextRequest } from "next/server";

import { MobileApiError, mobileGet, mobilePost, mobilePostOptions } from "../../../../lib/mobile-request";
import { parseNewRequest, supportEnabled } from "../../../../lib/support/model";
import { SupportError, createSupportRequest, listSupportRequests } from "../../../../lib/support/server";

// GET  /api/mobile/support  - the caller's own support requests.
// POST /api/mobile/support  - open a request. A retry with the same clientToken
//                             returns the same request (never a second one).
// Dark unless SUPPORT_ENABLED=true. Message text is never logged.

export const OPTIONS = mobilePostOptions;

function requireEnabled() {
  if (!supportEnabled(process.env.SUPPORT_ENABLED)) throw new MobileApiError(404, "unavailable");
}

function refuse(error: unknown): never {
  if (error instanceof SupportError) {
    throw new MobileApiError(error.failure.status, error.failure.code, error.failure.message);
  }
  throw error;
}

export function GET(request: NextRequest) {
  return mobileGet(request, "support-list", async () => {
    requireEnabled();
    try {
      const { rows } = await listSupportRequests();
      return { requests: rows };
    } catch (e) {
      return refuse(e);
    }
  });
}

export function POST(request: NextRequest) {
  return mobilePost(request, "support-create", async (body) => {
    requireEnabled();
    const input = parseNewRequest(body);
    if ("error" in input) {
      throw new MobileApiError(input.error === "invalid_request" ? 400 : 422, input.error);
    }
    try {
      return { request: await createSupportRequest(input) };
    } catch (e) {
      return refuse(e);
    }
  });
}

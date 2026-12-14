import { NextRequest } from "next/server";

import { MobileApiError, mobileGet, mobilePost, mobilePostOptions } from "../../../../../lib/mobile-request";
import { isUuid, parseReply, supportEnabled } from "../../../../../lib/support/model";
import {
  SupportError,
  getSupportRequest,
  markSupportSeen,
  replySupportRequest,
  reopenSupportRequest,
} from "../../../../../lib/support/server";

// GET  /api/mobile/support/:id - one of the caller's requests with its thread.
//      Someone else's id answers 404, exactly like one that does not exist.
// POST /api/mobile/support/:id - { action: "reply" | "reopen" | "seen", ... }.
//      reply/reopen carry { clientToken, body }; a retry stores one message.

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

export function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return mobileGet(request, "support-detail", async () => {
    requireEnabled();
    const { id } = await params;
    if (!isUuid(id)) throw new MobileApiError(404, "not_found", "That request was not found.");
    try {
      return { request: await getSupportRequest(id) };
    } catch (e) {
      return refuse(e);
    }
  });
}

export function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return mobilePost(request, "support-action", async (body) => {
    requireEnabled();
    const { id } = await params;
    if (!isUuid(id)) throw new MobileApiError(404, "not_found", "That request was not found.");
    const action = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).action : null;
    try {
      if (action === "seen") {
        await markSupportSeen(id);
        return { seen: true };
      }
      if (action !== "reply" && action !== "reopen") throw new MobileApiError(400, "invalid_request");
      const input = parseReply(body);
      if ("error" in input) throw new MobileApiError(input.error === "invalid_request" ? 400 : 422, input.error);
      const result = action === "reply" ? await replySupportRequest(id, input) : await reopenSupportRequest(id, input);
      return { result };
    } catch (e) {
      return refuse(e);
    }
  });
}

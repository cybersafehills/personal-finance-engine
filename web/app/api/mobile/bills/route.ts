import { NextRequest } from "next/server";

import { isBillsEnabled } from "../../../../lib/bills/gate";
import {
  getMobileBillList,
  MOBILE_BILLS_PAGE,
  parseBillStatusFilter,
} from "../../../../lib/bills/mobile-queries";
import { MobileApiError, mobileGet, mobilePost, mobilePostOptions } from "../../../../lib/mobile-request";
import { toMobileBillListItem } from "../../../../lib/mobile-bills";
import { getActiveWorkspaceId } from "../../../../lib/queries";

// GET /api/mobile/bills[?status=...] - the documents (invoices and receipts) in
// the Space the app is viewing, newest first, for the mobile app (ADR 0019).
// Read-only. The same per-Space gate as the web's /bills: when Bills is off for
// the Space the answer is 404 not_found, as the web page's notFound(). Scoped to
// the active Space explicitly (see lib/bills/mobile-queries.ts), newest 50 with
// `hasMore` when there are older ones.

export const OPTIONS = mobilePostOptions;

export function GET(request: NextRequest) {
  return mobileGet(request, "bills", async () => {
    const workspaceId = await getActiveWorkspaceId();
    if (!workspaceId || !isBillsEnabled(workspaceId)) {
      throw new MobileApiError(404, "not_found", "Bills isn't available here.");
    }
    const status = parseBillStatusFilter(request.nextUrl.searchParams.get("status"));
    if (status === null) {
      throw new MobileApiError(400, "invalid_status", "That isn't a document status.");
    }
    const { rows, hasMore } = await getMobileBillList(workspaceId, status);
    return { bills: rows.map(toMobileBillListItem), hasMore, pageSize: MOBILE_BILLS_PAGE };
  });
}

// Small documents go through the same validation, membership checks, duplicate detection and storage flow as web uploads.
const MAX_MOBILE_UPLOAD = 2 * 1024 * 1024;
export function POST(request: NextRequest) {
  return mobilePost(request, "bill-upload", async (body) => {
    const value = body as { filename?: unknown; base64?: unknown } | null;
    if (!value || typeof value.filename !== "string" || value.filename.length > 200 || typeof value.base64 !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(value.base64)) throw new MobileApiError(400, "invalid_upload", "Choose a PDF or image document.");
    const bytes = Uint8Array.from(Buffer.from(value.base64, "base64"));
    if (!bytes.length || bytes.length > MAX_MOBILE_UPLOAD) throw new MobileApiError(413, "too_large", "Use a file of 2 MB or less on mobile, or upload it on the website.");
    const form = new FormData();
    form.append("file", new File([bytes], value.filename));
    const { uploadBillDocument } = await import("../../../bills/actions");
    return { result: await uploadBillDocument(form) };
  }, 3 * 1024 * 1024);
}

import { NextRequest } from "next/server";
import { mobileGet, mobileOptions } from "../../../../../../lib/mobile-request";
import { isLenderSummaryEnabled } from "../../../../../../lib/lender-summary-flag";

// GET /api/mobile/lender-summaries/:id/document - one lender summary as a PDF, rendered from its
// stored figures. Ownership is the bearer token's own session (RLS). Unlike statements there is no
// stored artifact or storage bucket for lender summaries, so there is no signed URL to hand out:
// the PDF (typically a few kilobytes) is returned inline, base64-encoded, in the same
// {download | reason} envelope the statements route uses. Never charged.

export const OPTIONS = mobileOptions;

type Reason = "unavailable" | "not_found" | "failed";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return mobileGet(request, "lender-summary-document", async () => {
    const none = (reason: Reason) => ({ download: null, reason });
    if (!isLenderSummaryEnabled()) return none("unavailable");
    const { renderLenderSummaryDocument } = await import("../../../../../../lib/lender-summary");
    const result = await renderLenderSummaryDocument(id);
    if (!result.ok) return none(result.status === 404 ? "not_found" : "failed");
    return {
      download: {
        filename: result.filename,
        format: "pdf",
        contentType: "application/pdf",
        base64: result.pdf.toString("base64"),
      },
    };
  });
}

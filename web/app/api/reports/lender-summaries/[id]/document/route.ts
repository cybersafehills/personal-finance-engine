import { NextResponse } from "next/server";
import { isLenderSummaryEnabled } from "../../../../../../lib/lender-summary-flag";
import { renderLenderSummaryDocument } from "../../../../../../lib/lender-summary";

// Download one lender summary as a PDF, rendered from its stored figures. Ownership is the
// caller's own session (RLS); downloading is never charged.

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isLenderSummaryEnabled()) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const { id } = await params;
  const result = await renderLenderSummaryDocument(id);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return new NextResponse(new Uint8Array(result.pdf), {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${result.filename}"`,
      "cache-control": "private, no-store",
    },
  });
}

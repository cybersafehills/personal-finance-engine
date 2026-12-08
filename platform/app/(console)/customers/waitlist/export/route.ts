import { consoleRpc, requireSession } from "../../../../../lib/console/access";
import { waitlistCsv, type WaitlistExportRow } from "../../../../../lib/waitlist";

export const dynamic = "force-dynamic";

// The database checks manage_waitlist and records the export in the audit log.
export async function POST() {
  const session = await requireSession();
  const result = await consoleRpc<WaitlistExportRow[]>(session, "console_waitlist_export");
  if (!result.ok) return new Response("Export not permitted or unavailable.", { status: result.reason === "error" ? 503 : 403 });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(waitlistCsv(result.data), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="oneledger-waitlist-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}

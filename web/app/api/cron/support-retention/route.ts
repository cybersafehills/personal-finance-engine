import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { supabaseServer } from "../../../../lib/supabase-server";
import { reportServerError } from "../../../../lib/errors/server";

// Support retention tick: 90 days after the latest Resolved/Closed (proposed
// default, pending privacy/legal sign-off). NOT scheduled: nothing calls this
// until an operator wires it (supabase/scheduling/README.md).
//
// Two independent switches guard the destructive path:
//   * SUPPORT_RETENTION_EXECUTE_ENABLED=true (this route), and
//   * support_channel_controls 'retention_purge' (the database).
// Without the env switch this route only runs a DRY RUN, which returns counts
// and never ticket content. Held tickets are excluded by the database.

export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const execute = process.env.SUPPORT_RETENTION_EXECUTE_ENABLED === "true";
  try {
    const { data, error } = await supabaseServer().rpc("support_retention_run", {
      p_dry_run: !execute,
      p_limit: 200,
    });
    if (error) {
      // Message only: it carries no ticket content.
      console.error("support-retention: run failed", error.code, error.message);
      const disabled = error.message.includes("purge_disabled");
      if (!disabled) await reportServerError(new Error("run failed"), { where: "cron:support-retention" });
      return NextResponse.json({ error: disabled ? "purge_disabled" : "run failed" }, { status: disabled ? 409 : 500 });
    }
    return NextResponse.json(data);
  } catch (err) {
    await reportServerError(err, { where: "cron:support-retention" });
    console.error("support-retention: tick failed", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "tick failed" }, { status: 500 });
  }
}

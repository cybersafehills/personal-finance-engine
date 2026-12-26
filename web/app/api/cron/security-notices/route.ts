import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { type ResetNoticeKind, sendTwoStepResetNoticeEmail } from "../../../../lib/emails";
import { supabaseServer } from "../../../../lib/supabase-server";
import { reportServerError } from "../../../../lib/errors/server";

// Emails customers about two-step resets staff requested, approved or withdrew.
// The console cannot send mail, so it queues and this tick sends. Scheduled by
// supabase/scheduling/activate_security_notices.sql.
export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const supabase = supabaseServer();
  await supabase.rpc("purge_phone_sms_history");
  const { data, error } = await supabase.rpc("claim_mfa_security_notices", { p_limit: 25 });
  if (error) {
    console.error("security-notices: claim failed", error.message);
    await reportServerError(new Error("claim failed"), { where: "cron:security-notices" });
    return NextResponse.json({ error: "claim failed" }, { status: 500 });
  }
  let sent = 0;
  for (const notice of (data ?? []) as Array<{ id: string; kind: ResetNoticeKind; email: string }>) {
    // A failed send stays queued and is retried up to five times.
    if (!await sendTwoStepResetNoticeEmail(notice.email, notice.kind, notice.id)) continue;
    await supabase.rpc("mark_mfa_security_notice_sent", { p_id: notice.id });
    sent++;
  }
  return NextResponse.json({ claimed: (data ?? []).length, sent });
}

import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { recurringPaymentsScope } from "../../../../lib/recurring/gate";
import { supabaseServer } from "../../../../lib/supabase-server";
import { reportServerError } from "../../../../lib/errors/server";

// Daily tick for recurring payment reminders ("Rent is due tomorrow"). The
// database decides who is told and never sends the same alert twice
// (run_recurring_payment_reminders, 20270321000000), so calling this more
// often, or twice, is harmless.
//
// DARK with the rest of the feature: nothing is sent unless
// RECURRING_PAYMENTS_ENABLED is exactly "true", and only the Spaces in
// RECURRING_PAYMENTS_WORKSPACE_ALLOWLIST when that is set. The schedule is a
// separate, hand-run step: supabase/scheduling/activate_recurring_reminders.sql.
export async function POST(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const workspaces = recurringPaymentsScope();
  if (workspaces === false) {
    return NextResponse.json({ skipped: "disabled" });
  }

  try {
    const { data, error } = await supabaseServer().rpc("run_recurring_payment_reminders", {
      p_now: new Date().toISOString(),
      p_workspaces: workspaces,
    });
    if (error) {
      console.error("recurring-reminders: rpc failed", error.code);
      await reportServerError(new Error("reminder sweep failed"), { where: "cron:recurring-reminders" });
      return NextResponse.json({ error: "reminder sweep failed" }, { status: 500 });
    }
    return NextResponse.json(data ?? {});
  } catch (err) {
    await reportServerError(err, { where: "cron:recurring-reminders" });
    console.error("recurring-reminders: tick failed", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "tick failed" }, { status: 500 });
  }
}

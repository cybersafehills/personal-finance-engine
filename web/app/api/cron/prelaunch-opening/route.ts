import { type NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cron-auth";
import { isLaunched } from "../../../../lib/launch-state";
import { clampBatch } from "../../../../lib/prelaunch-opening";
import { runOpeningNow } from "../../../../lib/prelaunch-opening-run";

// Launch activation: emails every account created during the pre-launch
// hold a real "confirm your email" message, so each person can verify and
// enter their ORIGINAL account and workspace. Safe to run repeatedly - an
// account that was already sent one is skipped, a failed send is recorded
// and retried on the next run.
//
// Refuses to send until someone has flipped the launch switch in the
// platform console (Platform > Launch, which also has a "Send next batch"
// button that does the same as this route). A dry run works any time.
//
//   curl -X POST -H "x-report-cron-secret: $REPORT_CRON_SECRET" \
//     "https://app.oneledger.me/api/cron/prelaunch-opening?dry_run=1"
//   ... then without dry_run, repeated until `remaining` is 0.
//
// Never logs or returns an email address.
export const dynamic = "force-dynamic";

async function handle(request: NextRequest) {
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const params = request.nextUrl.searchParams;
  const dryRun = params.get("dry_run") === "1";
  if (!dryRun && !(await isLaunched({ fresh: true }))) {
    return NextResponse.json({ error: "not_launched" }, { status: 409 });
  }
  const result = await runOpeningNow({ batch: clampBatch(params.get("batch")), dryRun });
  return NextResponse.json({ ok: result.failed === 0, ...result });
}

export const POST = handle;
export const GET = handle;

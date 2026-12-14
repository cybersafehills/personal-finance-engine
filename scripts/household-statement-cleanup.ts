// ONE-TIME, MANUALLY-INVOKED script. Removes household statements made before
// the corrected statement worker went live (see web/lib/household-statement-cleanup.ts
// for exactly what). Deletion cannot be undone.
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Prints counts only.
//
//   Count (deletes nothing):
//     deno run -A --no-lock scripts/household-statement-cleanup.ts --before <ISO time>
//   Delete, once the owner has confirmed the counts:
//     ... --before <ISO time> --execute --confirm <value printed by the count>
//
// <ISO time> is when the corrected worker went live, e.g. 2026-12-20T09:00:00Z.

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  confirmation,
  counts,
  executeCleanup,
  planCleanup,
} from "../web/lib/household-statement-cleanup.ts";

function stop(message: string): never {
  console.error(message);
  Deno.exit(1);
}

const args = [...Deno.args];
const value = (flag: string) => {
  const i = args.indexOf(flag);
  return i < 0 ? undefined : args[i + 1];
};
const before = value("--before");
const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!before || !/(Z|[+-]\d{2}:\d{2})$/.test(before)) {
  stop("--before <ISO time with a timezone> is required");
}
if (!url || !key) stop("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

const db = createClient(url, key, { auth: { persistSession: false } });
const cutoff = new Date(before);
const plan = await planCleanup(db, cutoff);
console.log(`Database: ${new URL(url).host}`);
console.log(`Household statements made before ${cutoff.toISOString()}:`);
console.log(counts(plan));

if (!args.includes("--execute")) {
  console.log(`Nothing was deleted. To delete: --execute --confirm ${confirmation(plan)}`);
} else {
  if (value("--confirm") !== confirmation(plan)) {
    stop(`Not deleted: --confirm must be ${confirmation(plan)}. Check the counts again.`);
  }
  const late = await executeCleanup(db, plan);
  if (late > 0) console.log(`Also removed ${late} packs made while this ran.`);
  const after = await planCleanup(db, cutoff);
  console.log("After deleting:");
  console.log(counts(after));
  if (Object.values(counts(after)).some((n) => n > 0)) {
    stop("Something remains: run the count again.");
  }
}

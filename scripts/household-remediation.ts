// MANUALLY-INVOKED script for the household privacy remediation. See
// web/lib/household-remediation.ts for what it identifies and does, and
// scripts/household-remediation-counts.sql for a read-only count that needs no key.
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Prints counts only.
//
//   Dry run (writes nothing):
//     deno run -A --no-lock scripts/household-remediation.ts --before <ISO time>
//   Quarantine, once the owner has confirmed the counts:
//     ... --before <ISO time> --execute --operator <name> --confirm <printed value>
//
// --include-clean also takes household items that hold nothing hidden.
// <ISO time> is when the corrected web app and worker went live.

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  confirmation,
  counts,
  identify,
  QUARANTINE,
  remediate,
  selected,
} from "../web/lib/household-remediation.ts";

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
const includeClean = args.includes("--include-clean");
const all = await identify(db, cutoff);
const chosen = selected(all, includeClean);
console.log(`Database: ${new URL(url).host}`);
console.log(`Household items made before ${cutoff.toISOString()}:`);
console.table(counts(all));
console.log(
  `Selected: ${confirmation(chosen)}${includeClean ? "" : " (clean items left)"}`,
);

if (!args.includes("--execute")) {
  console.log(`Dry run: nothing was written. To act: --execute --operator <name> --confirm ${confirmation(chosen)}`);
} else {
  const operator = value("--operator");
  if (!operator) stop("--operator <name> is required, for the record");
  if (value("--confirm") !== confirmation(chosen)) {
    stop(`Nothing done: --confirm must be ${confirmation(chosen)}. Check the counts again.`);
  }
  const run = cutoff.toISOString().replace(/[:.]/g, "-");
  const { done } = await remediate(db, chosen, { run, operator });
  console.log(`Quarantined ${done} items. Record: ${QUARANTINE}/${run}/`);
  const after = selected(await identify(db, cutoff), includeClean);
  console.log(`Still selected afterwards: ${after.length}`);
  if (after.length > 0) stop("Something remains: run the dry run again.");
}

// Checks household-statement-cleanup.ts against a LOCAL Supabase with every
// migration applied (database, data API with its 1000-row cap, and storage).
// Seeds synthetic rows and files, then runs the real script.
//
//   supabase start
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... DB_URL=... \
//     deno run -A --no-lock scripts/household-statement-cleanup.verify.ts
//
// Refuses to run against anything but 127.0.0.1. Use a freshly reset database.

import { createClient } from "npm:@supabase/supabase-js@2";
import postgres from "npm:postgres@3";

const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const dbUrl = Deno.env.get("DB_URL")!;
for (const u of [url, dbUrl]) {
  if (new URL(u).hostname !== "127.0.0.1") throw new Error("local only");
}
const db = createClient(url, key, { auth: { persistSession: false } });
const sql = postgres(dbUrl, { onnotice: () => {} });
const bucket = db.storage.from("statement-artifacts");

let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}: ${name}`, ok ? "" : { got, want });
}

const space = async (kind: string) =>
  (await sql`insert into workspaces (name, kind) values (${kind}, ${kind}) returning id`)[0].id;
const household = await space("household");
const personal = await space("personal");
const organization = await space("organization");

const cutoff = new Date(Date.now() - 86_400_000);
const old = new Date(cutoff.getTime() - 86_400_000);
const fresh = new Date(cutoff.getTime() + 3_600_000);

let n = 0;
async function statements(ws: string, at: Date, count: number) {
  const rows = await sql`
    insert into statements (statement_id, workspace_id, period_start, period_end, timezone, created_at)
    select 'OL-ST-20260101-' || lpad((${n}::int + g)::text, 6, '0'), ${ws}, now(), now(), 'UTC', ${at}
    from generate_series(1, ${count}::int) g returning id`;
  n += count;
  return rows.map((r) => r.id as string);
}
const oldHousehold = await statements(household, old, 1205);
const newHousehold = await statements(household, fresh, 2);
const oldPersonal = await statements(personal, old, 1);
const oldOrg = await statements(organization, old, 1);

// More lines than one page of the API.
await sql`insert into statement_transactions (statement_id, occurred_at, direction, sort_index)
  select ${oldHousehold[0]}, now(), 'out', g from generate_series(1, 1100) g`;
await sql`insert into statement_transactions (statement_id, occurred_at, direction, sort_index)
  values (${oldPersonal[0]}, now(), 'out', 1), (${newHousehold[0]}, now(), 'out', 1)`;

async function put(path: string) {
  const { error } = await bucket.upload(path, new TextEncoder().encode("x"), {
    contentType: path.endsWith(".zip")
      ? "application/zip"
      : path.endsWith(".csv")
      ? "text/csv"
      : "application/pdf",
  });
  if (error) throw error;
  return path;
}
async function artifact(statement: string, format: string) {
  const path = await put(`statements/${statement}.${format}`);
  await sql`insert into statement_artifacts (statement_id, format, storage_path, byte_size, checksum)
    values (${statement}, ${format}, ${path}, 1, 'x')`;
  return path;
}
let p = 0;
async function pack(ws: string, at: Date, ids: string[]) {
  const [row] = await sql`
    insert into statement_packs (pack_id, workspace_id, statement_ids, created_at, status)
    values (${"OL-PK-20260101-" + String(++p).padStart(6, "0")}, ${ws}, ${ids}, ${at}, 'ready')
    returning id`;
  const path = await put(`packs/${row.id}.zip`);
  await sql`update statement_packs set storage_path = ${path} where id = ${row.id}`;
  return path;
}

const doomed = [
  await artifact(oldHousehold[0], "pdf"),
  await artifact(oldHousehold[0], "csv"),
  await artifact(oldHousehold.at(-1)!, "pdf"),
  await put(`statements/${oldHousehold[1]}.pdf`), // uploaded, row never written
  await pack(household, old, [oldHousehold[0]]),
  await pack(household, fresh, [oldHousehold[2], newHousehold[0]]), // new pack, old data
];
// More files than one page of the storage listing, in the folder all Spaces share.
for (let i = 2; i < 602; i += 50) {
  doomed.push(
    ...await Promise.all(
      oldHousehold.slice(i, i + 50).map((id) => put(`statements/${id}.pdf`)),
    ),
  );
}
const others = await statements(personal, old, 20);
const kept = [
  ...await Promise.all(others.map((id) => put(`statements/${id}.pdf`))),
  await artifact(newHousehold[0], "pdf"),
  await artifact(oldPersonal[0], "pdf"),
  await artifact(oldOrg[0], "csv"),
  await pack(household, fresh, [newHousehold[1]]),
  await pack(personal, old, [oldPersonal[0]]),
];

async function stored() {
  return (await sql`select name from storage.objects where bucket_id = 'statement-artifacts' order by name`)
    .map((r) => r.name as string);
}
const totals = async () =>
  (await sql`select (select count(*) from statements)::int s,
    (select count(*) from statement_transactions)::int t,
    (select count(*) from statement_artifacts)::int a,
    (select count(*) from statement_packs)::int k`)[0];

async function run(...args: string[]) {
  const out = await new Deno.Command(Deno.execPath(), {
    args: [
      "run",
      "-A",
      "--no-lock",
      new URL("./household-statement-cleanup.ts", import.meta.url).pathname,
      "--before",
      cutoff.toISOString(),
      ...args,
    ],
    env: { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key },
  }).output();
  const text = new TextDecoder().decode(out.stdout) +
    new TextDecoder().decode(out.stderr);
  console.log(text.replace(/^/gm, "    "));
  return { code: out.code, text };
}

const all = await stored();
const before = await totals();
const dry = await run();
const confirm = "statements=1205,packs=2,files=606";
check("dry run succeeds and prints the value to confirm", [dry.code, dry.text.includes(confirm)], [0, true]);
check("dry run deletes nothing", [await totals(), await stored()], [before, all]);

const wrong = await run("--execute", "--confirm", "statements=1204,packs=2,files=606");
check("a wrong confirmation deletes nothing", [wrong.code, await totals(), await stored()], [1, before, all]);
const none = await run("--execute");
check("no confirmation deletes nothing", [none.code, await totals()], [1, before]);

const done = await run("--execute", "--confirm", confirm);
check("the confirmed run succeeds", done.code, 0);
check("only the new household and other Spaces' rows remain", await totals(), { s: 24, t: 2, a: 3, k: 2 });
check("only their files remain", await stored(), [...kept].sort());
check("every targeted file is gone", (await stored()).filter((o) => doomed.includes(o)), []);
const again = await run("--execute", "--confirm", "statements=0,packs=0,files=0");
check("a second run finds nothing", [again.code, await totals()], [0, { s: 24, t: 2, a: 3, k: 2 }]);

await sql.end();
console.log(failed ? `${failed} FAILED` : "all passed");
Deno.exit(failed ? 1 : 0);

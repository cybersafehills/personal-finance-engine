// Checks household-remediation.ts and its read-only SQL count against a LOCAL Supabase with every
// migration applied (database, data API with its 1000-row cap, and storage).
// Seeds synthetic rows and files, then runs the real script.
//
//   supabase start
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ANON_KEY=... DB_URL=... \
//     deno run -A --no-lock scripts/household-remediation.verify.ts
//
// Refuses to run against anything but 127.0.0.1. Use a freshly reset database.

import { createClient } from "npm:@supabase/supabase-js@2";
import postgres from "npm:postgres@3";
import {
  confirmation,
  counts,
  identify,
  remediate,
  selected,
} from "../web/lib/household-remediation.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const dbUrl = Deno.env.get("DB_URL")!;
for (const u of [url, dbUrl]) {
  if (new URL(u).hostname !== "127.0.0.1") throw new Error("local only");
}
const db = createClient(url, key, { auth: { persistSession: false } });
const sql = postgres(dbUrl, { onnotice: () => {} });
let failed = 0;
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}: ${name}`, ok ? "" : { got, want });
}

const q = async (text: string) => await sql.unsafe(text);
const id = () => crypto.randomUUID();

async function user() {
  const u = id();
  await q(`insert into auth.users (id, email) values ('${u}', '${u}@verify.test')`);
  return u;
}
async function space(kind: string, members: string[]) {
  const ws = id();
  await q(`insert into workspaces (id, kind, name, created_by) values ('${ws}', '${kind}', '${kind}', '${members[0]}')`);
  for (const [i, m] of members.entries()) {
    await q(`insert into workspace_memberships (workspace_id, user_id, role, status, joined_at)
      values ('${ws}', '${m}', '${i ? "member" : "owner"}', 'active', now()) on conflict do nothing`);
  }
  return ws;
}
/** A private account of `owner` in `ws`, with `count` transactions. */
async function money(ws: string, owner: string, count: number) {
  const account = id(), source = id();
  await q(`insert into financial_sources (id, owner_user_id, provider, source_type, display_name, currency, visibility_mode)
    values ('${source}', '${owner}', 'bank', 'bank_account', 'S', 'RWF', 'personal_only')`);
  await q(`insert into accounts (id, name, provider, workspace_id, financial_source_id)
    values ('${account}', 'A-${account.slice(0, 8)}', 'bank', '${ws}', '${source}')`);
  const rows = await q(`insert into transactions (account_id, workspace_id, source, transaction_type, direction, status, currency,
      amount_rwf, fee_rwf, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason,
      occurred_at, parser_version, financial_source_id)
    select '${account}', '${ws}', 'manual', 'other', 'out', 'success', 'RWF', 10, 0, -10, 0, 'settled', true, 'verify',
      now() - interval '30 days', 'verify', '${source}' from generate_series(1, ${count}) returning id`);
  return Object.assign(rows.map((r) => r.id as string), { source });
}

const cutoff = new Date(Date.now() - 86_400_000);
const old = new Date(cutoff.getTime() - 86_400_000).toISOString();
const fresh = new Date(cutoff.getTime() + 3_600_000).toISOString();

const owner = await user(), member = await user();
const home = await space("household", [owner, member]);
const simple = await space("household", [owner, member]);
const personal = await space("personal", [owner]);
const organization = await space("organization", [owner]);

const ownerPrivate = await money(home, owner, 3);
const memberPrivate = await money(home, member, 2);
await money(simple, owner, 2);
const mine = await money(personal, owner, 1);

let n = 0;
async function statement(ws: string, by: string | null, at: string, lines: (string | null)[]) {
  const [row] = await q(`insert into statements (statement_id, workspace_id, created_by, period_start, period_end, timezone, created_at)
    values ('OL-ST-20260101-${String(++n).padStart(6, "0")}', '${ws}', ${by ? `'${by}'` : "null"}, now(), now(), 'UTC', '${at}') returning id`);
  for (const [i, t] of lines.entries()) {
    await q(`insert into statement_transactions (statement_id, transaction_id, occurred_at, direction, sort_index)
      values ('${row.id}', ${t ? `'${t}'` : "null"}, now(), 'out', ${i})`);
  }
  return row.id as string;
}
async function put(bucket: string, path: string, body = path) {
  const { error } = await db.storage.from(bucket).upload(path, new TextEncoder().encode(body), {
    contentType: path.endsWith(".zip") ? "application/zip" : path.endsWith(".csv") ? "text/csv" : "application/pdf",
  });
  if (error) throw new Error(`${bucket}/${path}: ${error.message}`);
  return { bucket, path };
}
async function artifact(statementId: string, format: string) {
  const file = await put("statement-artifacts", `statements/${statementId}.${format}`);
  await q(`insert into statement_artifacts (statement_id, format, storage_path, byte_size, checksum)
    values ('${statementId}', '${format}', '${file.path}', 1, 'x')`);
  return file;
}
let p = 0;
async function pack(ws: string, at: string, ids: string[]) {
  const pid = id();
  const file = await put("statement-artifacts", `packs/${pid}.zip`);
  await q(`insert into statement_packs (id, pack_id, workspace_id, statement_ids, created_at, status, storage_path)
    values ('${pid}', 'OL-PK-20260101-${String(++p).padStart(6, "0")}', '${ws}', '{${ids.join(",")}}', '${at}', 'ready', '${file.path}')`);
  return { id: pid, file };
}
async function exportJob(ws: string, by: string, at: string) {
  const jid = id();
  const file = await put("integration-exports", `${ws}/${jid}.csv`);
  await q(`insert into export_jobs (id, workspace_id, created_by, format, status, storage_path, created_at)
    values ('${jid}', '${ws}', '${by}', 'csv', 'completed', '${file.path}', '${at}')`);
  return { id: jid, file };
}
async function accountantPackage(ws: string, by: string, from: number, to: number) {
  const pid = id();
  const file = await put("integration-accountant-packages", `${ws}/${pid}.zip`);
  await q(`insert into accountant_packages (id, workspace_id, created_by, period_start, period_end, status, storage_path, created_at)
    values ('${pid}', '${ws}', '${by}', current_date - ${from}, current_date - ${to}, 'ready', '${file.path}', '${old}')`);
  return { id: pid, file };
}

// Statements: more affected ones than one page of the API, each with a file.
const bulk: string[] = [];
for (let i = 0; i < 520; i++) bulk.push(await statement(home, member, old, [ownerPrivate[0]]));
for (let i = 0; i < bulk.length; i += 40) {
  await Promise.all(bulk.slice(i, i + 40).map((s) => put("statement-artifacts", `statements/${s}.pdf`)));
}
const leaked = await statement(home, member, old, [memberPrivate[0], ownerPrivate[1]]);
const ownOnly = await statement(home, member, old, memberPrivate);
const unknown = await statement(home, null, old, [ownerPrivate[2]]);
const untraced = await statement(home, member, old, [memberPrivate[0], null]);
// Only the member's own lines, but the owner's account was requested too.
const named = await statement(home, member, old, [memberPrivate[1]]);
await q(`update statements set account_ids = '{${ownerPrivate.source},${memberPrivate.source}}' where id = '${named}'`);
const after = await statement(home, member, fresh, [memberPrivate[1]]);
const mineStatement = await statement(personal, owner, old, mine);
const orgStatement = await statement(organization, owner, old, []);
const leakedPdf = await artifact(leaked, "pdf");
const leakedCsv = await artifact(leaked, "csv");
const keptFiles = [
  await artifact(ownOnly, "pdf"),
  await artifact(after, "pdf"),
  await artifact(mineStatement, "pdf"),
  await artifact(orgStatement, "csv"),
];
const leakedPack = await pack(home, fresh, [leaked, after]);
const cleanPack = await pack(home, old, [ownOnly]);
keptFiles.push(cleanPack.file, (await pack(personal, old, [mineStatement])).file);

const leakedExport = await exportJob(home, member, old);
const cleanExport = await exportJob(simple, owner, old);
const simpleLeak = await exportJob(simple, member, old);
keptFiles.push((await exportJob(personal, owner, old)).file, (await exportJob(home, member, fresh)).file);
const leakedPackage = await accountantPackage(home, member, 60, 1);
// Nothing hidden falls in this period, but the cover counts every account.
const emptyPeriod = await accountantPackage(home, member, 400, 300);
const lonePackage = await accountantPackage(simple, owner, 60, 1);
// The other member's rows and account are removed after the files were made, so
// nothing stored shows what the files held.
const left = await space("household", [owner, member]);
const theirs = await money(left, owner, 2);
await money(left, member, 1);
const staleExport = await exportJob(left, member, old);
const stalePackage = await accountantPackage(left, member, 60, 1);
await q(`delete from transactions where id in ('${theirs.join("','")}')`);
await q(`delete from accounts where financial_source_id = '${theirs.source}'`);

const BUCKETS = ["statement-artifacts", "integration-exports", "integration-accountant-packages"];
async function stored() {
  return (await q(`select bucket_id || '/' || name as k from storage.objects
    where bucket_id in ('${BUCKETS.join("','")}') order by 1`)).map((r) => r.k as string);
}
const totals = async () =>
  (await q(`select (select count(*) from statements)::int statements,
    (select count(*) from statement_packs)::int packs,
    (select count(*) from export_jobs)::int exports,
    (select count(*) from accountant_packages)::int packages,
    (select count(*) from transactions)::int transactions,
    (select count(*) from storage.objects where bucket_id = 'remediation-quarantine')::int quarantined`))[0];

async function run(...args: string[]) {
  const out = await new Deno.Command(Deno.execPath(), {
    args: ["run", "-A", "--no-lock", new URL("./household-remediation.ts", import.meta.url).pathname,
      "--before", cutoff.toISOString(), ...args],
    env: { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key },
  }).output();
  const text = new TextDecoder().decode(out.stdout) + new TextDecoder().decode(out.stderr);
  console.log(text.replace(/^/gm, "    "));
  return { code: out.code, text };
}

// 1. The service-role identification and the read-only SQL count must agree.
const items = await identify(db, cutoff);
const found = counts(items);
const psql = await new Deno.Command(Deno.env.get("PSQL") ?? "psql", {
  args: [dbUrl, "-v", "ON_ERROR_STOP=1", "-At", "-F", "|", "-v", "VERBOSITY=terse", "-f",
    new URL("./household-remediation-counts.sql", import.meta.url).pathname],
}).output();
const sqlText = new TextDecoder().decode(psql.stdout) + new TextDecoder().decode(psql.stderr);
console.log(sqlText.replace(/^/gm, "    "));
check("the SQL count runs", psql.code, 0);
const sqlCount = (item: string, exposure: string) =>
  Number(sqlText.match(new RegExp(`^${item}\\|${exposure}\\|(\\d+)$`, "m"))?.[1] ?? 0);
for (const [kind, label] of [["statement", "statement"], ["export", "export"], ["package", "accountant package"]]) {
  // the SQL uses now() as its cutoff, so newer fixtures count there too
  const newer = kind === "statement" || kind === "export" ? 1 : 0;
  const total = (["affected", "indeterminate", "clean"] as const).reduce((s, e) => s + sqlCount(label, e), 0);
  check(`${kind}: SQL total matches`, total, found[kind].affected + found[kind].indeterminate + found[kind].clean + newer);
}
check("statements classified", found.statement, { affected: 522, indeterminate: 2, clean: 1, files: 523 });
check("packs classified", [found.pack.affected, found.pack.clean], [1, 1]);
// Without a record of their contents, no household export or package is clean.
check("exports classified", [found.export.affected, found.export.indeterminate, found.export.clean], [2, 2, 0]);
check("packages classified", [found.package.affected, found.package.indeterminate, found.package.clean], [2, 2, 0]);

// 2. Dry runs and refusals write nothing.
const all = await stored();
const before = await totals();
const chosen = selected(items, false);
const confirm = confirmation(chosen);
const dry = await run();
check("dry run succeeds and prints the value", [dry.code, dry.text.includes(confirm)], [0, true]);
await run("--execute", "--operator", "verify", "--confirm", "items=1,files=1");
await run("--execute", "--confirm", confirm);
check("dry run and refusals change nothing", [await totals(), await stored()], [before, all]);

// 3. A signed link issued before remediation works until then.
const { data: link } = await db.storage.from(leakedExport.file.bucket).createSignedUrl(leakedExport.file.path, 300);
check("signed link works before", (await fetch(link!.signedUrl)).status, 200);

// 4. Killed midway, then run again.
let removals = 0;
const dying = {
  from: db.from.bind(db),
  rpc: db.rpc.bind(db),
  storage: {
    getBucket: db.storage.getBucket.bind(db.storage),
    createBucket: db.storage.createBucket.bind(db.storage),
    from: (b: string) => {
      const api = db.storage.from(b);
      return {
        list: api.list.bind(api),
        download: api.download.bind(api),
        upload: api.upload.bind(api),
        remove: (paths: string[]) => {
          // the leaked statement's second file is gone, its row is not
          if (paths[0] === leakedCsv.path || paths[0] === leakedPdf.path) removals++;
          if (removals === 2) throw new Error("killed");
          return api.remove(paths);
        },
      };
    },
  },
};
const runName = cutoff.toISOString().replace(/[:.]/g, "-");
let killed = "";
try {
  await remediate(dying, chosen, { run: runName, operator: "verify" });
} catch (e) {
  killed = (e as Error).message;
}
check("the first attempt was interrupted", killed, "killed");
check("the interrupted statement still has its row",
  (await q(`select count(*)::int c from statements where id = '${leaked}'`))[0].c, 1);
const rest = selected(await identify(db, cutoff), false);
const done = await run("--execute", "--operator", "verify", "--confirm", confirmation(rest));
check("the rerun completes", done.code, 0);

// 5. What is left, and what was kept as evidence.
const end = await totals();
check("affected and untraceable statements are gone; others stay",
  end.statements, before.statements - 524);
check("only the affected pack is gone", end.packs, before.packs - 1);
check("export and package rows are kept", [end.exports, end.packages], [before.exports, before.packages]);
check("no transaction changed", end.transactions, before.transactions);
check("affected exports are withdrawn",
  (await q(`select status, storage_path, error->>'code' as code from export_jobs where id in ('${leakedExport.id}', '${simpleLeak.id}')`))
    .map((r) => [r.status, r.storage_path, r.code]),
  [["failed", null, "withdrawn"], ["failed", null, "withdrawn"]]);
check("the statement that only named a hidden account is gone",
  (await q(`select count(*)::int c from statements where id = '${named}'`))[0].c, 0);
check("the package whose period was empty is withdrawn",
  (await q(`select status from accountant_packages where id = '${emptyPeriod.id}'`))[0].status, "failed");
check("the affected package is withdrawn",
  (await q(`select status, storage_path from accountant_packages where id = '${leakedPackage.id}'`))
    .map((r) => [r.status, r.storage_path]), [["failed", null]]);
const remaining = await stored();
check("files whose contents cannot be checked are withdrawn by default",
  (await q(`select count(*)::int c from (select status from export_jobs where id in ('${staleExport.id}', '${cleanExport.id}')
    union all select status from accountant_packages where id in ('${stalePackage.id}', '${lonePackage.id}')) x
    where status = 'failed'`))[0].c, 4);
check("every kept file is still there", keptFiles.filter((f) => !remaining.includes(`${f.bucket}/${f.path}`)), []);
check("nothing else is left", remaining.length, keptFiles.length);
check("the signed link no longer works", (await fetch(link!.signedUrl)).ok, false);
const copy = async (f: { bucket: string; path: string }) =>
  await (await db.storage.from("remediation-quarantine").download(`${runName}/files/${f.bucket}/${f.path}`)).data?.text();
for (const f of [leakedPdf, leakedCsv, leakedPack.file, leakedExport.file, leakedPackage.file]) {
  check(`quarantined copy matches: ${f.bucket}`, await copy(f), f.path);
}
const saved = await (await db.storage.from("remediation-quarantine").download(`${runName}/rows/statement/${leaked}.json`)).data?.text();
check("the removed statement's rows are on record", JSON.parse(saved!).lines.length, 2);
const anon = createClient(url, Deno.env.get("ANON_KEY")!, { auth: { persistSession: false } });
const peek = await anon.storage.from("remediation-quarantine").download(`${runName}/rows/statement/${leaked}.json`);
check("the quarantine is not readable without the service role", peek.data, null);
check("a third run finds nothing selected", selected(await identify(db, cutoff), false).length, 0);

await sql.end();
console.log(failed ? `${failed} FAILED` : "all passed");
Deno.exit(failed ? 1 : 0);

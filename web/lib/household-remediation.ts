/**
 * Controlled remediation of household files made before the privacy fixes:
 * generated statements, statement packs, data exports and accountant packages
 * that can hold another member's private account.
 *
 * Nothing is destroyed. Each item's rows are written, and its files copied, to
 * a private quarantine bucket that only the service role can read; then the
 * originals are removed, which also stops any signed URL already issued for
 * them. Purging the quarantine is a separate decision and is not done here.
 *
 * Never writes to transactions, accounts, schedules or uploaded documents.
 * Run through scripts/household-remediation.ts.
 */

// The client is passed in, untyped, so this needs no dependency of its own.
// deno-lint-ignore-file no-explicit-any
/* eslint-disable @typescript-eslint/no-explicit-any */

export const QUARANTINE = "remediation-quarantine";
const STATEMENTS = "statement-artifacts";
const EXPORTS = "integration-exports";
const PACKAGES = "integration-accountant-packages";
const PAGE = 500; // below the data API's 1000-row cap
const CHUNK = 100; // keeps id lists short enough for a URL

export type Kind = "statement" | "pack" | "export" | "package";
/**
 * affected: holds rows from, or names, an account its creator cannot see now.
 * indeterminate: that cannot be decided from what is stored.
 * clean: every row and account it can hold is one its creator can see. Only
 * statements (and their packs) keep enough to show that.
 * "Now" matters: a change of sharing since the file was made is not recorded.
 */
export type Exposure = "affected" | "indeterminate" | "clean";

export type FileRef = { bucket: string; path: string };
export type Item = {
  kind: Kind;
  id: string;
  workspaceId: string;
  createdBy: string | null;
  exposure: Exposure;
  files: FileRef[];
  bundles?: string[];
};

type Row = Record<string, any>;

function fail(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what}: ${error.message}`);
}

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) {
    out.push(items.slice(i, i + CHUNK));
  }
  return out;
}

/** Every matching row, by id keyset. Throws rather than return a partial list. */
async function readAll(
  db: any,
  table: string,
  columns: string,
  narrow: (query: any) => any,
): Promise<Row[]> {
  const rows: Row[] = [];
  let after: string | null = null;
  for (;;) {
    let query = narrow(db.from(table).select(columns)).order("id").limit(PAGE);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    fail(`read ${table}`, error);
    const page = (data ?? []) as Row[];
    if (page.length === 0) return rows;
    rows.push(...page);
    after = page[page.length - 1].id as string;
  }
}

async function listFolder(
  db: any,
  bucket: string,
  folder: string,
): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0;; offset += PAGE) {
    const { data, error } = await db.storage.from(bucket).list(folder, {
      limit: PAGE,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    fail(`list ${bucket}/${folder}`, error);
    const page = (data ?? []) as { name: string }[];
    paths.push(...page.map((o) => (folder ? `${folder}/${o.name}` : o.name)));
    if (page.length < PAGE) return paths;
  }
}

const folderOf = (path: string) =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

/** Which of these files exist now. */
async function existing(db: any, files: FileRef[]): Promise<Set<string>> {
  const folders = new Map<string, [string, string]>();
  for (const f of files) {
    folders.set(`${f.bucket}|${folderOf(f.path)}`, [
      f.bucket,
      folderOf(f.path),
    ]);
  }
  const found = new Set<string>();
  for (const [bucket, folder] of folders.values()) {
    for (const path of await listFolder(db, bucket, folder)) {
      found.add(`${bucket}/${path}`);
    }
  }
  return new Set(
    files.map((f) => `${f.bucket}/${f.path}`).filter((k) => found.has(k)),
  );
}

export async function identify(db: any, cutoff: Date): Promise<Item[]> {
  if (!Number.isFinite(cutoff.getTime()) || cutoff.getTime() > Date.now()) {
    throw new Error("the cutoff must be a real time in the past");
  }
  const before = cutoff.toISOString();
  const households = (await readAll(
    db,
    "workspaces",
    "id",
    (q) => q.eq("kind", "household"),
  )).map((w) => w.id as string);

  const inHouseholds = async (
    table: string,
    columns: string,
    narrow: (q: any) => any = (q) => q,
  ) => {
    const rows: Row[] = [];
    for (const ids of chunks(households)) {
      rows.push(
        ...await readAll(
          db,
          table,
          columns,
          (q) => narrow(q.in("workspace_id", ids)),
        ),
      );
    }
    return rows;
  };

  // What each creator can see, by the database's own rule.
  const visibility = new Map<string, Set<string>>();
  async function visible(workspaceId: string, userId: string) {
    const key = `${workspaceId}|${userId}`;
    let set = visibility.get(key);
    if (!set) {
      const { data, error } = await db.rpc("visible_source_ids_for_user", {
        p_workspace_id: workspaceId,
        p_user_id: userId,
      });
      fail("source visibility", error);
      set = new Set((data ?? []) as string[]);
      visibility.set(key, set);
    }
    return set;
  }

  const items: Item[] = [];
  const statementExposure = new Map<string, Exposure>();
  const statements = await inHouseholds(
    "statements",
    "id, workspace_id, created_by, account_ids",
    (q) => q.lt("created_at", before),
  );
  const artifactPaths = new Map<string, string[]>();
  for (const ids of chunks(statements.map((s) => s.id as string))) {
    for (
      const a of await readAll(
        db,
        "statement_artifacts",
        "id, statement_id, storage_path",
        (q) => q.in("statement_id", ids),
      )
    ) {
      const list = artifactPaths.get(a.statement_id) ?? [];
      list.push(a.storage_path as string);
      artifactPaths.set(a.statement_id, list);
    }
  }

  for (const s of statements) {
    let exposure: Exposure = "indeterminate";
    if (s.created_by) {
      const sources = await visible(s.workspace_id, s.created_by);
      const lines = await readAll(
        db,
        "statement_transactions",
        "id, transaction_id",
        (q) => q.eq("statement_id", s.id),
      );
      const ids = lines.map((l) => l.transaction_id).filter(Boolean);
      let hidden = false;
      let found = 0;
      for (const batch of chunks(ids as string[])) {
        const rows = await readAll(
          db,
          "transactions",
          "id, financial_source_id",
          (q) => q.in("id", batch),
        );
        found += rows.length;
        hidden ||= rows.some((t) => !sources.has(t.financial_source_id));
      }
      // A requested account is named in the file even with no line from it.
      hidden ||= ((s.account_ids ?? []) as string[]).some((a) =>
        !sources.has(a)
      );
      // A line whose transaction is gone cannot be traced to an account.
      exposure = hidden
        ? "affected"
        : found < lines.length
        ? "indeterminate"
        : "clean";
    }
    statementExposure.set(s.id, exposure);
    const paths = new Set([
      `statements/${s.id}.pdf`,
      `statements/${s.id}.csv`,
      ...(artifactPaths.get(s.id) ?? []),
    ]);
    items.push({
      kind: "statement",
      id: s.id,
      workspaceId: s.workspace_id,
      createdBy: s.created_by,
      exposure,
      files: [...paths].map((path) => ({ bucket: STATEMENTS, path })),
    });
  }

  // A pack is as exposed as what it bundles, whenever it was made.
  const rank: Exposure[] = ["clean", "indeterminate", "affected"];
  for (
    const p of await inHouseholds(
      "statement_packs",
      "id, workspace_id, created_by, created_at, statement_ids, storage_path",
    )
  ) {
    const bundles = (p.statement_ids ?? []) as string[];
    const known = bundles.filter((id) => statementExposure.has(id));
    const old = new Date(p.created_at) < cutoff;
    if (!old && known.length === 0) continue;
    let exposure: Exposure = old && known.length < bundles.length
      ? "indeterminate"
      : "clean";
    for (const id of known) {
      const e = statementExposure.get(id)!;
      if (rank.indexOf(e) > rank.indexOf(exposure)) exposure = e;
    }
    const paths = new Set([`packs/${p.id}.zip`]);
    if (p.storage_path) paths.add(p.storage_path);
    items.push({
      kind: "pack",
      id: p.id,
      workspaceId: p.workspace_id,
      createdBy: p.created_by,
      exposure,
      bundles,
      files: [...paths].map((path) => ({ bucket: STATEMENTS, path })),
    });
  }

  // Exports and packages do not record what went in. They are affected if the
  // Space holds any row their creator cannot see, and otherwise indeterminate:
  // rows the file holds may have been removed since. A package cover also
  // counts every account of the Space, whatever the period.
  const accounts = await inHouseholds(
    "accounts",
    "id, workspace_id, financial_source_id",
  );
  async function hiddenRows(row: Row, period: boolean): Promise<Exposure> {
    if (!row.created_by) return "indeterminate";
    const seen = await visible(row.workspace_id, row.created_by);
    // `period` is true for packages only.
    if (
      period && accounts.some((a) =>
        a.workspace_id === row.workspace_id &&
        !seen.has(a.financial_source_id)
      )
    ) {
      return "affected";
    }
    const sources = [...seen];
    let query = db.from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", row.workspace_id);
    if (sources.length > 0) {
      query = query.or(
        `financial_source_id.is.null,financial_source_id.not.in.(${
          sources.join(",")
        })`,
      );
    }
    if (period) {
      // A day of slack each side: the package's days are in a local timezone.
      query = query
        .gte("occurred_at", shiftDay(row.period_start, -1))
        .lt("occurred_at", shiftDay(row.period_end, 2));
    }
    const { count, error } = await query;
    fail("count hidden transactions", error);
    return (count ?? 0) > 0 ? "affected" : "indeterminate";
  }

  for (
    const [kind, table, bucket, columns, period] of [
      ["export", "export_jobs", EXPORTS, "", false],
      [
        "package",
        "accountant_packages",
        PACKAGES,
        ", period_start, period_end",
        true,
      ],
    ] as const
  ) {
    const rows = await inHouseholds(
      table,
      `id, workspace_id, created_by, storage_path${columns}`,
      (q) => q.lt("created_at", before).not("storage_path", "is", null),
    );
    for (const r of rows) {
      items.push({
        kind,
        id: r.id,
        workspaceId: r.workspace_id,
        createdBy: r.created_by,
        exposure: await hiddenRows(r, period),
        files: [{ bucket, path: r.storage_path }],
      });
    }
  }

  const present = await existing(db, items.flatMap((i) => i.files));
  for (const item of items) {
    item.files = item.files.filter((f) =>
      present.has(`${f.bucket}/${f.path}`)
    );
  }
  return items;
}

function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString();
}

/** What a run acts on: clean items only when the owner asks for all of them. */
export function selected(items: Item[], includeClean: boolean): Item[] {
  return items.filter((i) => includeClean || i.exposure !== "clean");
}

export function counts(items: Item[]) {
  const table: Record<string, Record<Exposure | "files", number>> = {};
  for (const kind of ["statement", "pack", "export", "package"]) {
    table[kind] = { affected: 0, indeterminate: 0, clean: 0, files: 0 };
  }
  for (const i of items) {
    table[i.kind][i.exposure]++;
    table[i.kind].files += i.files.length;
  }
  return table;
}

/** The value the owner confirms: what will be acted on, as counted. */
export function confirmation(items: Item[]): string {
  return `items=${items.length},files=${
    items.reduce((n, i) => n + i.files.length, 0)
  }`;
}

/** Writes a record once. A rerun must never replace earlier evidence. */
async function record(db: any, path: string, value: unknown): Promise<void> {
  const { error } = await db.storage.from(QUARANTINE).upload(
    path,
    new TextEncoder().encode(JSON.stringify(value, null, 2)),
    { contentType: "application/json", upsert: false },
  );
  if (error && !/exist/i.test(error.message)) fail(`record ${path}`, error);
}

async function ensureQuarantine(db: any): Promise<void> {
  const { data } = await db.storage.getBucket(QUARANTINE);
  if (data) {
    if (data.public) throw new Error("the quarantine bucket is public");
    return;
  }
  const { error } = await db.storage.createBucket(QUARANTINE, {
    public: false,
  });
  fail("create quarantine bucket", error);
}

async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await blob.arrayBuffer(),
  );
  return [...new Uint8Array(digest)].map((b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

async function download(db: any, bucket: string, path: string): Promise<Blob> {
  const { data, error } = await db.storage.from(bucket).download(path);
  fail(`download ${bucket}/${path}`, error);
  return data as Blob;
}

/** Copies, checks the copy byte for byte, and only then removes the original. */
async function quarantine(db: any, run: string, file: FileRef) {
  const target = `${run}/files/${file.bucket}/${file.path}`;
  const original = await download(db, file.bucket, file.path);
  const hash = await sha256(original);
  const { error } = await db.storage.from(QUARANTINE).upload(target, original, {
    contentType: original.type || "application/octet-stream",
    upsert: false,
  });
  if (error && !/exist/i.test(error.message)) fail(`copy ${target}`, error);
  if (await sha256(await download(db, QUARANTINE, target)) !== hash) {
    throw new Error(`copy of ${file.bucket}/${file.path} does not match`);
  }
  const removed = await db.storage.from(file.bucket).remove([file.path]);
  fail(`remove ${file.bucket}/${file.path}`, removed.error);
  return { ...file, quarantinedAt: target, sha256: hash };
}

const TABLES: Record<Kind, string> = {
  statement: "statements",
  pack: "statement_packs",
  export: "export_jobs",
  package: "accountant_packages",
};

/**
 * Quarantines the items. Safe to run again after any failure: finished items
 * are no longer identified, and an unfinished one is picked up where it stopped.
 */
export async function remediate(
  db: any,
  items: Item[],
  options: { run: string; operator: string },
): Promise<{ done: number }> {
  const { run, operator } = options;
  await ensureQuarantine(db);
  const started = new Date().toISOString();
  await record(db, `${run}/attempts/${started}.json`, {
    operator,
    started,
    items,
  });

  let done = 0;
  for (const item of items) {
    const table = TABLES[item.kind];
    const { data: row, error } = await db.from(table).select("*")
      .eq("id", item.id).maybeSingle();
    fail(`read ${table}`, error);
    if (!row) continue;
    const snapshot: Row = { item, row };
    if (item.kind === "statement") {
      snapshot.lines = await readAll(
        db,
        "statement_transactions",
        "*",
        (q) => q.eq("statement_id", item.id),
      );
      snapshot.artifacts = await readAll(
        db,
        "statement_artifacts",
        "*",
        (q) => q.eq("statement_id", item.id),
      );
    }
    await record(db, `${run}/rows/${item.kind}/${item.id}.json`, snapshot);

    const moved = [];
    for (const file of item.files) {
      moved.push(await quarantine(db, run, file));
    }
    const left = await existing(db, item.files);
    if (left.size > 0) throw new Error(`${item.id}: files are still stored`);

    if (item.kind === "statement" || item.kind === "pack") {
      const gone = await db.from(table).delete().eq("id", item.id);
      fail(`delete ${table}`, gone.error);
    } else {
      // The request stays in the person's history; only its file is withdrawn.
      const updated = await db.from(table).update({
        status: "failed",
        storage_path: null,
        error: {
          code: "withdrawn",
          message:
            "Withdrawn after a privacy fix. Please create this file again.",
        },
      }).eq("id", item.id);
      fail(`withdraw ${table}`, updated.error);
    }
    await record(db, `${run}/results/${item.kind}/${item.id}.json`, {
      finished: new Date().toISOString(),
      operator,
      files: moved,
    });
    done++;
  }
  await record(db, `${run}/attempts/${started}.finished.json`, {
    finished: new Date().toISOString(),
    done,
  });
  return { done };
}

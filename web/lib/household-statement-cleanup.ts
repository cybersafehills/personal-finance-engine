/**
 * One-time removal of household statements made before the corrected statement
 * worker went live: they can hold another member's private transactions.
 * Run through scripts/household-statement-cleanup.ts with a service-role client.
 *
 * Targets, in Spaces of kind "household" only:
 *   - statements created before the cutoff (lines and artifact rows cascade);
 *   - statement packs created before the cutoff, or bundling a targeted statement;
 *   - the stored PDF, CSV and ZIP files of those rows.
 * Schedules, uploaded provider documents and export files are not touched.
 */

// The client is passed in, untyped, so this needs no dependency of its own.
// deno-lint-ignore-file no-explicit-any
/* eslint-disable @typescript-eslint/no-explicit-any */
export const BUCKET = "statement-artifacts";
const PAGE = 500; // below the data API's 1000-row cap
const CHUNK = 100; // keeps id lists short enough for a URL

export type CleanupPlan = {
  householdIds: string[];
  statementIds: string[];
  packs: { id: string; statementIds: string[] }[];
  lines: number;
  artifactRows: number;
  objects: string[];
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

/** Full paths of the files in one folder of the bucket. */
async function listFolder(db: any, folder: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0;; offset += PAGE) {
    const { data, error } = await db.storage.from(BUCKET).list(folder, {
      limit: PAGE,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    fail(`list ${folder}`, error);
    const page = (data ?? []) as { name: string }[];
    paths.push(...page.map((o) => `${folder}/${o.name}`));
    if (page.length < PAGE) return paths;
  }
}

/** Which of these paths exist in the bucket now. */
async function existing(db: any, paths: Set<string>): Promise<string[]> {
  const folders = new Set(
    [...paths].map((p) => p.slice(0, p.lastIndexOf("/"))),
  );
  const found: string[] = [];
  for (const folder of folders) {
    found.push(...(await listFolder(db, folder)).filter((p) => paths.has(p)));
  }
  return found.sort();
}

export async function planCleanup(db: any, cutoff: Date): Promise<CleanupPlan> {
  if (!Number.isFinite(cutoff.getTime()) || cutoff.getTime() > Date.now()) {
    throw new Error("the cutoff must be a real time in the past");
  }
  const households = (await readAll(
    db,
    "workspaces",
    "id",
    (q) => q.eq("kind", "household"),
  )).map((w) => w.id as string);

  const statementIds: string[] = [];
  const allPacks: Row[] = [];
  for (const ids of chunks(households)) {
    statementIds.push(
      ...(await readAll(db, "statements", "id", (q) =>
        q.in("workspace_id", ids).lt("created_at", cutoff.toISOString())))
        .map((s) => s.id as string),
    );
    allPacks.push(
      ...await readAll(
        db,
        "statement_packs",
        "id, created_at, statement_ids, storage_path",
        (q) => q.in("workspace_id", ids),
      ),
    );
  }
  const targeted = new Set(statementIds);
  const packs = allPacks.filter((p) =>
    new Date(p.created_at as string) < cutoff ||
    ((p.statement_ids ?? []) as string[]).some((id) => targeted.has(id))
  );

  // Paths follow from ids, so a file whose row was never written is found too.
  const candidates = new Set<string>();
  for (const id of statementIds) {
    candidates.add(`statements/${id}.pdf`);
    candidates.add(`statements/${id}.csv`);
  }
  for (const p of packs) {
    candidates.add(`packs/${p.id}.zip`);
    if (p.storage_path) candidates.add(p.storage_path as string);
  }
  let lines = 0;
  let artifactRows = 0;
  for (const ids of chunks(statementIds)) {
    const { count, error } = await db.from("statement_transactions")
      .select("statement_id", { count: "exact", head: true })
      .in("statement_id", ids);
    fail("count statement_transactions", error);
    lines += count ?? 0;
    const artifacts = await readAll(
      db,
      "statement_artifacts",
      "id, storage_path",
      (q) => q.in("statement_id", ids),
    );
    artifactRows += artifacts.length;
    for (const a of artifacts) candidates.add(a.storage_path as string);
  }

  return {
    householdIds: households,
    statementIds,
    packs: packs.map((p) => ({
      id: p.id as string,
      statementIds: (p.statement_ids ?? []) as string[],
    })),
    lines,
    artifactRows,
    objects: await existing(db, candidates),
  };
}

export function counts(plan: CleanupPlan) {
  return {
    statements: plan.statementIds.length,
    statement_transactions: plan.lines,
    statement_artifacts: plan.artifactRows,
    statement_packs: plan.packs.length,
    stored_files: plan.objects.length,
  };
}

/** The value the owner confirms: what will be deleted, as counted. */
export function confirmation(plan: CleanupPlan): string {
  return `statements=${plan.statementIds.length},packs=${plan.packs.length},files=${plan.objects.length}`;
}

async function removeObjects(db: any, paths: string[]): Promise<void> {
  for (const batch of chunks(paths)) {
    const { error } = await db.storage.from(BUCKET).remove(batch);
    fail("remove files", error);
  }
}

/**
 * Deletes what `plan` lists. Files go first, so a failure leaves the rows that
 * name them and a rerun finishes the job. Cannot be undone.
 *
 * Returns how many packs it also removed because they were made, from a
 * targeted statement, after the plan was counted.
 */
export async function executeCleanup(
  db: any,
  plan: CleanupPlan,
): Promise<number> {
  const wanted = new Set(plan.objects);
  await removeObjects(db, plan.objects);
  const left = await existing(db, wanted);
  if (left.length > 0) {
    throw new Error(`${left.length} files are still stored; no rows deleted`);
  }

  for (const ids of chunks(plan.packs.map((p) => p.id))) {
    const { error } = await db.from("statement_packs").delete().in("id", ids);
    fail("delete statement_packs", error);
  }
  for (const ids of chunks(plan.statementIds)) {
    const { error } = await db.from("statements").delete().in("id", ids);
    fail("delete statements", error);
  }

  // A download or pack made while this ran could have written a file or a pack.
  const late: string[] = [];
  for (const ids of chunks(plan.statementIds)) {
    for (const id of ids) {
      wanted.add(`statements/${id}.pdf`);
      wanted.add(`statements/${id}.csv`);
    }
    for (const households of chunks(plan.householdIds)) {
      const packs = await readAll(
        db,
        "statement_packs",
        "id",
        (q) =>
          q.in("workspace_id", households).overlaps("statement_ids", ids),
      );
      for (const p of packs) {
        late.push(p.id as string);
        wanted.add(`packs/${p.id}.zip`);
      }
    }
  }
  for (const ids of chunks([...new Set(late)])) {
    const { error } = await db.from("statement_packs").delete().in("id", ids);
    fail("delete statement_packs", error);
  }
  await removeObjects(db, await existing(db, wanted));
  const remaining = await existing(db, wanted);
  if (remaining.length > 0) {
    throw new Error(`${remaining.length} files are still stored; run again`);
  }
  return new Set(late).size;
}

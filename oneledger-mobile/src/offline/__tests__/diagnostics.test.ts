import { collectStorageDiagnostics, describeUnavailable } from "../diagnostics";
import { LOCAL_SCHEMA_VERSION } from "../migrations";
import { openTestDb } from "../test-db";

describe("describeUnavailable", () => {
  it("gives each failure its own code so a tester can tell them apart", () => {
    const codes = (["no_encryption", "key_lost", "open_failed"] as const).map((r) => describeUnavailable(r).code);
    expect(new Set(codes).size).toBe(3);
  });
  it("says existing data was preserved whenever the store could not be opened", () => {
    expect(describeUnavailable("key_lost").detail).toMatch(/preserved/);
    expect(describeUnavailable("open_failed").detail).toMatch(/preserved/);
    expect(describeUnavailable(null).code).toBe("open_failed");
  });
});

describe("collectStorageDiagnostics", () => {
  it("reports the schema version and an empty store", async () => {
    const { db, close } = await openTestDb();
    const d = await collectStorageDiagnostics(db);
    expect(d).toMatchObject({
      schemaVersion: LOCAL_SCHEMA_VERSION,
      expectedSchemaVersion: LOCAL_SCHEMA_VERSION,
      outbox: {},
      transactionsBySyncState: {},
      firstDownloadComplete: false,
      lastSyncedAt: null,
    });
    close();
  });

  it("counts queued work by state without exposing any content", async () => {
    const { db, close } = await openTestDb();
    await db.run(
      "INSERT INTO outbox (op_id, seq, op_type, entity_type, entity_id, payload, state, created_at) VALUES ('a',1,'create_manual_transaction','transaction','t1','{\"secret\":1}','pending','2026-12-12T00:00:00Z')",
    );
    const d = await collectStorageDiagnostics(db);
    expect(d.outbox).toEqual({ pending: 1 });
    expect(JSON.stringify(d)).not.toContain("secret");
    close();
  });
});

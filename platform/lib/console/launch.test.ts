import assert from "node:assert/strict";
import { test } from "node:test";
import { batchSize, confirmed, openingBatch } from "./launch.ts";

test("launching needs LAUNCH typed exactly; going back needs HOLD", () => {
  assert.equal(confirmed(true, "LAUNCH"), true);
  assert.equal(confirmed(true, " LAUNCH "), true);
  assert.equal(confirmed(true, "launch"), false);
  assert.equal(confirmed(true, "HOLD"), false);
  assert.equal(confirmed(false, "HOLD"), true);
  assert.equal(confirmed(false, "LAUNCH"), false);
});

test("batch size is 1 to 100, 25 when unclear", () => {
  assert.equal(batchSize("10"), 10);
  assert.equal(batchSize("500"), 100);
  assert.equal(batchSize("0"), 25);
  assert.equal(batchSize("x"), 25);
});

test("asks the customer app with the staff token and returns only counts", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ ok: true, dryRun: false, eligible: 30, sent: 25, failed: 0, remaining: 5 }), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await openingBatch("a.b.c", { dryRun: false, batch: 25 }, fake);
  assert.deepEqual(r, { ok: true, counts: { eligible: 30, sent: 25, failed: 0, remaining: 5 } });
  assert.equal(calls[0].url, "https://app.oneledger.me/api/console/launch-opening");
  assert.equal((calls[0].init.headers as Record<string, string>).authorization, "Bearer a.b.c");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { dry_run: false, batch: 25 });
});

test("explains a refusal before launch and survives a network failure", async () => {
  const refused = (async () => new Response(JSON.stringify({ error: "not_launched" }), { status: 409 })) as unknown as typeof fetch;
  assert.deepEqual(await openingBatch("t", { dryRun: false }, refused), { ok: false, error: "OneLedger has not launched yet. Launch first, then send." });
  const down = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
  const r = await openingBatch("t", { dryRun: true }, down);
  assert.equal(r.ok, false);
});

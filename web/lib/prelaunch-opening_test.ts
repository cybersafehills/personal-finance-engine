import { assertEquals } from "jsr:@std/assert@1";
import {
  clampBatch,
  OPENING_CLAIM_KEY,
  OPENING_ERROR_KEY,
  OPENING_SENT_KEY,
  type OpeningUser,
  runOpening,
} from "./prelaunch-opening.ts";

const NOW = new Date("2027-01-01T08:00:00Z");

function world(users: OpeningUser[], failFor: Set<string> = new Set()) {
  const sends: string[] = [];
  const deps = {
    listUsers: () => Promise.resolve(users.map((u) => structuredClone(u))),
    patchMetadata: (id: string, patch: Record<string, unknown>) => {
      const u = users.find((x) => x.id === id)!;
      u.app_metadata = { ...(u.app_metadata ?? {}) };
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete u.app_metadata[k];
        else u.app_metadata[k] = v;
      }
      return Promise.resolve();
    },
    sendConfirmation: (email: string) => {
      sends.push(email);
      return Promise.resolve(
        failFor.has(email) ? { ok: false as const, code: "smtp_down" } : { ok: true as const },
      );
    },
    now: () => NOW,
  };
  return { deps, sends, users };
}

const held = (id: string, extra: Record<string, unknown> = {}): OpeningUser => ({
  id,
  email: `${id}@x.test`,
  email_confirmed_at: null,
  app_metadata: { prelaunch_hold: true, ...extra },
});

Deno.test("only unconfirmed held accounts are eligible", async () => {
  const w = world([
    held("aaaaaaaa11"),
    { ...held("bbbbbbbb22"), email_confirmed_at: "2027-01-01T00:00:00Z" },
    { id: "cccccccc33", email: "c@x.test", app_metadata: {} },
  ]);
  const r = await runOpening(w.deps, { batch: 10, dryRun: false });
  assertEquals(w.sends, ["aaaaaaaa11@x.test"]);
  assertEquals([r.eligible, r.sent, r.failed, r.remaining], [1, 1, 0, 0]);
});

Deno.test("a repeat run never sends a second opening email", async () => {
  const w = world([held("aaaaaaaa11"), held("bbbbbbbb22")]);
  await runOpening(w.deps, { batch: 10, dryRun: false });
  const again = await runOpening(w.deps, { batch: 10, dryRun: false });
  assertEquals(w.sends.length, 2);
  assertEquals([again.eligible, again.sent], [0, 0]);
  assertEquals(typeof w.users[0].app_metadata![OPENING_SENT_KEY], "string");
  assertEquals(OPENING_CLAIM_KEY in w.users[0].app_metadata!, false);
});

Deno.test("a failed delivery is recorded, not marked sent, and retried next run", async () => {
  const fail = new Set(["aaaaaaaa11@x.test"]);
  const w = world([held("aaaaaaaa11"), held("bbbbbbbb22")], fail);
  const first = await runOpening(w.deps, { batch: 10, dryRun: false });
  assertEquals([first.sent, first.failed], [1, 1]);
  assertEquals(first.outcomes.find((o) => o.outcome === "failed")?.code, "smtp_down");
  const meta = w.users[0].app_metadata!;
  assertEquals(OPENING_SENT_KEY in meta, false);
  assertEquals((meta[OPENING_ERROR_KEY] as { code: string }).code, "smtp_down");

  fail.clear();
  const retry = await runOpening(w.deps, { batch: 10, dryRun: false });
  assertEquals([retry.eligible, retry.sent, retry.failed], [1, 1, 0]);
  assertEquals(OPENING_ERROR_KEY in w.users[0].app_metadata!, false);
});

Deno.test("a send that throws is a recorded failure, not a crash", async () => {
  const w = world([held("aaaaaaaa11")]);
  w.deps.sendConfirmation = () => Promise.reject(new Error("boom"));
  const r = await runOpening(w.deps, { batch: 10, dryRun: false });
  assertEquals([r.sent, r.failed], [0, 1]);
  assertEquals(r.outcomes[0].code, "send_threw");
});

Deno.test("a fresh claim is skipped, a stale one is retried", async () => {
  const fresh = new Date(NOW.getTime() - 60_000).toISOString();
  const stale = new Date(NOW.getTime() - 3_600_000).toISOString();
  const w = world([
    held("aaaaaaaa11", { [OPENING_CLAIM_KEY]: fresh }),
    held("bbbbbbbb22", { [OPENING_CLAIM_KEY]: stale }),
  ]);
  const r = await runOpening(w.deps, { batch: 10, dryRun: false });
  assertEquals(w.sends, ["bbbbbbbb22@x.test"]);
  assertEquals(r.eligible, 1);
});

Deno.test("batching leaves the rest for the next run; dry run sends nothing", async () => {
  const w = world([held("aaaaaaaa11"), held("bbbbbbbb22"), held("cccccccc33")]);
  const dry = await runOpening(w.deps, { batch: 2, dryRun: true });
  assertEquals([w.sends.length, dry.eligible, dry.attempted], [0, 3, 0]);
  const one = await runOpening(w.deps, { batch: 2, dryRun: false });
  assertEquals([one.sent, one.remaining], [2, 1]);
  const two = await runOpening(w.deps, { batch: 2, dryRun: false });
  assertEquals([two.sent, two.remaining], [1, 0]);
  assertEquals(w.sends.length, 3);
});

Deno.test("outcomes never contain an address", async () => {
  const w = world([held("aaaaaaaa11")]);
  const r = await runOpening(w.deps, { batch: 10, dryRun: false });
  assertEquals(JSON.stringify(r).includes("@"), false);
});

Deno.test("batch size is clamped", () => {
  assertEquals([clampBatch(null), clampBatch("0"), clampBatch("7"), clampBatch("9999")], [25, 25, 7, 100]);
});

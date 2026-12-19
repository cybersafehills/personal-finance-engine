import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { chargeFor, NOT_AVAILABLE, type Outcome, type Rpc, statementChargeOutcome } from "./run.ts";
import type { CreditQuote } from "../../shared/credits.ts";

const QUOTE: CreditQuote = {
  service: "pdf_statement", label: "PDF statement", enabled: true, plan: "free", funding: "credits",
  creditCost: 10, balance: 25, allowanceIncluded: null, allowanceUsed: 0, periodResetsAt: "",
};

function fakeDb(hold: Record<string, unknown> | { error: string }) {
  const calls: string[] = [];
  const rpc: Rpc = async (fn) => {
    calls.push(fn);
    if (fn === "credit_reserve") return "error" in hold ? { data: null, error: { message: hold.error as string } } : { data: hold, error: null };
    return { data: "ok", error: null };
  };
  return { rpc, calls };
}
const fresh = { reservation_id: "r1", status: "reserved", replayed: false };
const opts = <T>(run: () => Promise<T>, outcome: (r: T) => Outcome) =>
  ({ workspaceId: "w", service: "pdf_statement" as const, requestKey: "k", run, outcome, log: () => {} });

Deno.test("a delivered service is charged once: reserve then commit", async () => {
  const db = fakeDb(fresh);
  assertEquals(await chargeFor(db.rpc, QUOTE, opts(async () => "pdf", () => "delivered")), "pdf");
  assertEquals(db.calls, ["credit_reserve", "credit_commit"]);
});

Deno.test("a failed or thrown service is never charged", async () => {
  const failed = fakeDb(fresh);
  await chargeFor(failed.rpc, QUOTE, opts(async () => "x", () => "failed"));
  assertEquals(failed.calls, ["credit_reserve", "credit_release"]);
  const thrown = fakeDb(fresh);
  await assertRejects(() => chargeFor(thrown.rpc, QUOTE, opts(async () => { throw new Error("boom"); }, () => "delivered")));
  assertEquals(thrown.calls, ["credit_reserve", "credit_release"]);
});

Deno.test("a double submit never frees the first request's charge", async () => {
  // The second request shares the first one's hold and gets a deduped result: it must leave it alone.
  const db = fakeDb({ reservation_id: "r1", status: "reserved", replayed: true });
  await chargeFor(db.rpc, QUOTE, opts(async () => "same", () => "duplicate"));
  assertEquals(db.calls, ["credit_reserve"]);
  // A duplicate on a fresh hold (made before credits existed) gives the hold back.
  const old = fakeDb(fresh);
  await chargeFor(old.rpc, QUOTE, opts(async () => "same", () => "duplicate"));
  assertEquals(old.calls, ["credit_reserve", "credit_release"]);
});

Deno.test("a request whose earlier attempt was given back must start over", async () => {
  const db = fakeDb({ reservation_id: "r1", status: "released", replayed: true });
  let ran = false;
  const r = await chargeFor(db.rpc, QUOTE, opts(async () => { ran = true; return "x"; }, () => "delivered"));
  assertEquals(ran, false);
  assertEquals((r as { kind: string }).kind, "credits");
});

Deno.test("no credits: refused before the service runs; credits off: runs as before", async () => {
  const poor = fakeDb({ error: "insufficient_credits" });
  let ran = false;
  const r = await chargeFor(poor.rpc, QUOTE, opts(async () => { ran = true; return "x"; }, () => "delivered"));
  assertEquals(ran, false);
  assertEquals((r as { message: string }).message, "You don't have enough credits for this.");
  const off = fakeDb(fresh);
  assertEquals(await chargeFor(off.rpc, { ...QUOTE, enabled: false }, opts(async () => "x", () => "delivered")), "x");
  assertEquals(await chargeFor(off.rpc, null, opts(async () => "y", () => "delivered")), "y");
  assertEquals(off.calls, []);
});

Deno.test("a queued service keeps its hold for the worker instead of charging now", async () => {
  const db = fakeDb(fresh);
  await chargeFor(db.rpc, QUOTE, opts(async () => "queued", () => "queued"));
  assertEquals(db.calls, ["credit_reserve", "credit_await_delivery"]);
});

Deno.test("the worker charges a ready statement, gives back a failed or deleted one, and waits otherwise", () => {
  assertEquals(statementChargeOutcome({ status: "ready" }), "commit");
  assertEquals(statementChargeOutcome({ status: "failed" }), "release");
  assertEquals(statementChargeOutcome(null), "release");
  assertEquals(statementChargeOutcome({ status: "generating" }), "wait");
});

Deno.test("a credits-only service is refused, not run free, when credits are off or the service is unavailable", async () => {
  let ran = 0;
  const run = async () => { ran++; return "x"; };
  for (const q of [null, { ...QUOTE, enabled: false }, { ...QUOTE, funding: "unavailable" as const }]) {
    const db = fakeDb(fresh);
    const r = await chargeFor(db.rpc, q, { ...opts(run, () => "delivered"), required: true });
    assertEquals(r, { ok: false, kind: "credits", message: NOT_AVAILABLE });
    assertEquals(db.calls, []);
  }
  assertEquals(ran, 0);
});

Deno.test("a credits-only service is charged like any other once it is available", async () => {
  const db = fakeDb(fresh);
  assertEquals(await chargeFor(db.rpc, QUOTE, { ...opts(async () => "x", () => "delivered"), required: true }), "x");
  assertEquals(db.calls, ["credit_reserve", "credit_commit"]);
});

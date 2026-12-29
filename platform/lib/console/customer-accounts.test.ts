import assert from "node:assert/strict";
import test from "node:test";
import { readActionForm, summarise } from "./customer-accounts.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-12-29T10:00:00Z");
const form = (o: Record<string, string>, ids: string[] = [A]) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ reason: "Test account clean-up", ...o })) f.set(k, v);
  for (const id of ids) f.append("id", id);
  return f;
};
const problem = (f: FormData) => {
  const r = readActionForm(f, now);
  return "problem" in r ? r.problem : null;
};

test("a suspension needs a user and a reason, and repeats count once", () => {
  assert.deepEqual(readActionForm(form({ action: "suspend" }, [A, B, A]), now),
    { action: "suspend", ids: [A, B], reason: "Test account clean-up", until: null });
  assert.match(problem(form({ action: "suspend" }, []))!, /at least one/);
  assert.match(problem(form({ action: "suspend", reason: "short" }))!, /reason/);
  assert.match(problem(form({ action: "suspend" }, ["not-an-id"]))!, /from the list/);
  assert.match(problem(form({ action: "suspend" }, Array.from({ length: 26 }, (_, i) => A.slice(0, -2) + String(i + 10))))!, /up to 25/);
  assert.match(problem(form({ action: "constructor" }))!, /what to do/);
});

test("a pause runs to the end of its last day in Kigali", () => {
  const r = readActionForm(form({ action: "pause", until: "2026-12-31" }), now);
  assert.equal("until" in r && r.until, "2026-12-31T21:59:59.000Z");
  assert.match(problem(form({ action: "pause" }))!, /last day/);
  assert.match(problem(form({ action: "pause", until: "2026-12-28" }))!, /last day/);
});

test("each deletion needs its own typed word", () => {
  assert.match(problem(form({ action: "delete" }))!, /DELETE/);
  assert.match(problem(form({ action: "delete_now", confirm: "DELETE" }))!, /ERASE/);
  assert.equal(problem(form({ action: "delete_now", confirm: "ERASE" })), null);
});

test("the summary says what was not changed", () => {
  const ok = { id: A, name: "A", error: null };
  const no = { id: B, name: "B", error: "Refused" };
  assert.equal(summarise("suspend", [ok]), "1 user suspended.");
  assert.equal(summarise("delete", [ok, ok, no]), "2 users scheduled for deletion. 1 user not changed.");
  assert.equal(summarise("pause", [no]), "Nothing was changed.");
});

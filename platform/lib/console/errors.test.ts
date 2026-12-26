import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { friendlyError } from "./errors.ts";

test("known database codes become actionable messages", () => {
  assert.match(friendlyError("ERROR: self_approval_forbidden"), /different owner/);
  assert.match(friendlyError("note_required"), /note is required/);
});
test("check violations and unknown errors never leak raw text", () => {
  assert.match(friendlyError('new row violates check constraint "x"'), /not valid/);
  const generic = friendlyError("relation \"secret_table\" does not exist");
  assert.ok(!generic.includes("secret_table"));
});
test("every refusal App content can give has its own message", () => {
  const sql = readFileSync(new URL("../../../supabase/migrations/20270419000000_console_app_content.sql", import.meta.url), "utf8");
  const codes = [...new Set([...sql.matchAll(/raise exception '([a-z_]+)/g)].map((m) => m[1]))].filter((c) => c !== "not_authenticated");
  assert.ok(codes.length >= 12);
  for (const code of codes) assert.doesNotMatch(friendlyError(code), /Something went wrong/, code);
  assert.match(friendlyError("content_bad_setting: irembo_bill_mtn"), /One of the values/);
  assert.match(friendlyError("content_category_used"), /Move them first/);
  assert.match(friendlyError("content_bad_category"), /Choose another/);
});

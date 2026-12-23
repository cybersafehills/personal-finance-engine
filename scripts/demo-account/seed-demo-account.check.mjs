// Run: node --test scripts/demo-account/seed-demo-account.check.mjs
// The script must refuse any database that is not local unless both flags are given.
// Nothing here goes online: the addresses use the reserved .invalid ending.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./seed-demo-account.mjs", import.meta.url));
const EMAIL = "demo@example.invalid";
const REMOTE = "https://project.supabase.invalid";
const run = (args, env = {}) => spawnSync(process.execPath, [script, ...args], {
  encoding: "utf8",
  env: { PATH: process.env.PATH, HOME: process.env.HOME, SUPABASE_ANON_KEY: "x", SUPABASE_SERVICE_ROLE_KEY: "x", DEMO_EMAIL: EMAIL, ...env },
});
const refused = (args, env) => {
  const r = run(args, { SUPABASE_URL: REMOTE, ...env });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /this is not a local database/);
};

test("refuses a remote database without the flags", () => {
  refused([]);
  refused(["--dry-run"]);
  refused(["--teardown"]);
});
test("one flag alone, or the wrong email, is not enough", () => {
  refused(["--allow-production"]);
  refused(["--confirm", EMAIL]);
  refused(["--allow-production", "--confirm", "someone@example.invalid"]);
});
test("a host that only starts like a local one is remote", () => {
  refused([], { SUPABASE_URL: "http://localhost.example.invalid" });
  refused([], { SUPABASE_URL: "http://127.0.0.1.example.invalid" });
});
test("both flags pass the guard", () => {
  const r = run(["--dry-run", "--allow-production", "--confirm", EMAIL], { SUPABASE_URL: REMOTE });
  assert.doesNotMatch(r.stderr, /not a local database/);
  assert.match(r.stderr, /could not look up the account/);
});
test("without an address it means the local database", () => {
  const r = run(["--dry-run"]);
  assert.doesNotMatch(r.stderr, /not a local database/);
});

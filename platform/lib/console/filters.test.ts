import assert from "node:assert/strict";
import test from "node:test";
import { activityHref, filterActivity, filterAudit, isFiltered, parseAuditFilter, withParams } from "./filters.ts";

const row = (o: Partial<Parameters<typeof filterAudit>[0][number]> = {}) => ({
  actor_role: "platform_owner", actor_ref: "d0e13ff6", action: "waitlist.viewed", target_type: "waitlist", target_id: null,
  outcome: "success", reason: null, correlation_id: "a35153f6-0000-0000-0000-000000000000", ...o,
});

test("parse drops junk and keeps only known outcomes", () => {
  const f = parseAuditFilter({ q: "  hi ", outcome: "weird", corr: "not hex!" });
  assert.deepEqual(f, { q: "hi", outcome: "", role: "", corr: "" });
  assert.equal(isFiltered(f), true);
  assert.equal(isFiltered(parseAuditFilter({})), false);
});

test("audit filters combine (AND) and match text case-insensitively", () => {
  const rows = [row(), row({ action: "pricing.price_version_added", target_type: "subscription_product", outcome: "denied" }), row({ actor_role: "support_agent" })];
  assert.equal(filterAudit(rows, parseAuditFilter({ q: "WAITLIST" })).length, 2);
  assert.equal(filterAudit(rows, parseAuditFilter({ outcome: "denied" })).length, 1);
  assert.equal(filterAudit(rows, parseAuditFilter({ role: "support_agent", q: "waitlist" })).length, 1);
});

test("correlation id filter finds every event of one request by prefix", () => {
  const rows = [row(), row({ correlation_id: "ffff0000-0000-0000-0000-000000000000" })];
  assert.equal(filterAudit(rows, parseAuditFilter({ corr: "a35153f6" })).length, 1);
});

test("activity filter and drill-down links", () => {
  const rows = [{ event: "staff_directory.viewed", subject: "page access-management", category: "Administration", status: "success" }];
  assert.equal(filterActivity(rows, "directory").length, 1);
  assert.equal(filterActivity(rows, "zzz").length, 0);
  assert.equal(activityHref({ event_type: "registration", event: "New registration" }, false), "/customers/registrations");
  assert.equal(activityHref({ event_type: "admin_action", event: "a.b" }, false), null);
  assert.equal(activityHref({ event_type: "admin_action", event: "a.b" }, true), "/security/audit-logs?q=a.b");
});

test("withParams drops empty values", () => {
  assert.equal(withParams("/x", { q: "a b", outcome: "" }), "/x?q=a+b");
  assert.equal(withParams("/x", {}), "/x");
});

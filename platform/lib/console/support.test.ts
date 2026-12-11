import assert from "node:assert/strict";
import test from "node:test";
import { customerSignals, filterTickets, hoursUntil, parseTicketFilter, quietDays, type TicketRow } from "./support.ts";

const t = (o: Partial<TicketRow> = {}): TicketRow => ({ id: "1", ref: "T-00001", subject: "Cannot sign in", category: "account_access", priority: "normal", status: "open", updated_at: "2026-12-01T00:00:00Z", customer_ref: "35ed5db8", assignee_email: null, ...o });
const now = new Date("2026-12-11T12:00:00Z");

test("ticket filters combine and 'me' needs a known email", () => {
  const rows = [t(), t({ id: "2", ref: "T-00002", priority: "urgent", assignee_email: "a@x.rw" }), t({ id: "3", subject: "Import failed", category: "transaction_import" })];
  assert.equal(filterTickets(rows, parseTicketFilter({ q: "import" }), null).length, 1);
  assert.equal(filterTickets(rows, parseTicketFilter({ who: "unassigned" }), null).length, 2);
  assert.equal(filterTickets(rows, parseTicketFilter({ who: "me" }), "a@x.rw").length, 1);
  assert.equal(filterTickets(rows, parseTicketFilter({ who: "me" }), null).length, 0);
  assert.equal(filterTickets(rows, parseTicketFilter({ priority: "bogus" }), null).length, 3);
  assert.equal(filterTickets(rows, parseTicketFilter({ q: "35ed" }), null).length, 3);
});

test("quietDays only counts active tickets idle for a full day", () => {
  assert.equal(quietDays({ status: "open", updated_at: "2026-12-01T12:00:00Z" }, now), 10);
  assert.equal(quietDays({ status: "resolved", updated_at: "2026-12-01T12:00:00Z" }, now), null);
  assert.equal(quietDays({ status: "open", updated_at: "2026-12-11T06:00:00Z" }, now), null);
});

const cust = { status: "active", email_confirmed: true, onboarding_step: "completed", last_sign_in_at: "2026-12-10T00:00:00Z", workspaces: [{ accounts: 2, connections: 1, last_activity: "2026-12-09T00:00:00Z" }] };
test("a healthy customer has no signals", () => assert.deepEqual(customerSignals(cust, now), []));
test("signals are plain facts, one per condition", () => {
  const keys = (c: Parameters<typeof customerSignals>[0]) => customerSignals(c, now).map((s) => s.key);
  assert.deepEqual(keys({ ...cust, email_confirmed: false, onboarding_step: "setup" }), ["email", "onboarding"]);
  assert.deepEqual(keys({ ...cust, workspaces: [] }), ["no_ws"]);
  assert.deepEqual(keys({ ...cust, workspaces: [{ accounts: 0, connections: 0, last_activity: null }] }), ["no_accounts"]);
  assert.deepEqual(keys({ ...cust, workspaces: [{ accounts: 1, connections: 0, last_activity: null }] }), ["no_conn"]);
  assert.deepEqual(keys({ ...cust, last_sign_in_at: "2026-10-01T00:00:00Z", workspaces: [{ accounts: 1, connections: 1, last_activity: "2026-10-02T00:00:00Z" }] }), ["quiet"]);
});

test("channel filters: whatsapp and needs-reply", () => {
  const rows = [t({ source: "whatsapp", awaiting_staff: true }), t({ id: "2", source: "whatsapp", awaiting_staff: false }), t({ id: "3", source: "staff_logged" })];
  assert.equal(filterTickets(rows, parseTicketFilter({ chan: "whatsapp" }), null).length, 2);
  assert.equal(filterTickets(rows, parseTicketFilter({ chan: "needs_reply" }), null).length, 1);
  assert.equal(parseTicketFilter({ chan: "x" }).chan, "");
});

test("hoursUntil never goes negative and tolerates missing times", () => {
  assert.equal(hoursUntil("2026-12-12T00:00:00Z", now), 12);
  assert.equal(hoursUntil("2026-12-10T00:00:00Z", now), 0);
  assert.equal(hoursUntil(null, now), 0);
});

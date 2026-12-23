import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY, TEMPLATE_CSV, codeProblem, fieldsFor, filterCodes, planImport, readTable, sampleCode, suggestReference, tidyCode, toPayload, type ConsoleCode, type Directory } from "./ussd.ts";

const code = (over: Partial<ConsoleCode>): ConsoleCode => ({
  id: "1", slug: "mtn-rwanda-balance", name: "Balance", code: "*182*6*1#", category: "account_inquiry", intent: "check_balance", networks: ["mtn"], state: "published",
  provider: "mtn-rwanda", provider_name: "MTN Rwanda", verified_at: null, review_due_at: null, updated_at: "", open_reports: 0, ...over,
});
const dir: Directory = { providers: [{ id: "p", slug: "mtn-rwanda", name: "MTN Rwanda", kind: "mno", networks: ["mtn"], status: "active", live: 1, total: 1 }], codes: [code({})] };
const problem = (c: string, intent = "", networks = ["mtn"]) => codeProblem({ code: c, intent, networks, fields: fieldsFor(c, []) });

test("a normal code and a code with fields are fine", () => {
  for (const c of ["*182#", "*182*1*1*{phone}*{amount}#", "*720*1*{meter}*{amount}#"]) assert.equal(problem(c), null, c);
});
test("codes that must never reach a phone are explained", () => {
  assert.match(problem("*21*{phone}#")!, /forwarding/);
  assert.match(problem("*182*1*1*0788123456*{amount}#")!, /account number/);
  assert.match(problem("*182*{pin}#")!, /PIN/);
  assert.match(problem("182#")!, /starts with/);
  assert.match(problem("*182*")!, /ends with/);
  assert.match(problem("*182**1#")!, /single stars/);
});
test("a bill code needs a network and one customer number", () => {
  assert.equal(problem("*777*{account}*{amount}#", "pay_internet_postpaid"), null);
  assert.match(problem("*777*{amount}#", "pay_internet_postpaid")!, /customer's number/);
  assert.match(problem("*777*{account}#", "pay_water", [])!, /network/);
  assert.match(problem("*777*{account}*{name}#", "pay_water")!, /only ask/);
  assert.match(problem("*777*{account}*{account}#", "pay_water")!, /only ask/);
  assert.match(codeProblem({ code: "*777*{account}#", intent: "pay_tv", networks: ["mtn"], fields: fieldsFor("*777*{account}#", []), providerKind: "mno" })!, /TV company/);
});
test("typing is tidied and references are suggested", () => {
  assert.equal(tidyCode(" *182* 1*{Meter Number}# "), "*182*1*{meter_number}#");
  assert.equal(suggestReference("mtn-rwanda", "MTN - buy data"), "mtn-rwanda-buy-data");
  assert.equal(sampleCode("*1*{phone}#", fieldsFor("*1*{phone}#", [])), "*1*0781234567#");
  assert.deepEqual(fieldsFor("*1*{meter_number}#", [])[0].kind, "meter_number");
});
test("the table reader takes commas, tabs, semicolons and quoted cells", () => {
  assert.deepEqual(readTable('a,b\r\n"x, ""y""",2\r\n\r\n'), [["a", "b"], ['x, "y"', "2"]]);
  assert.deepEqual(readTable("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(readTable("a;b\n1;2"), [["a", "b"], ["1", "2"]]);
});
test("the example file reads cleanly", () => {
  const plan = planImport(TEMPLATE_CSV, dir);
  assert.equal(plan.error, null);
  assert.deepEqual(plan.lines.map((l) => [l.status, l.note]), [["new", "New provider"], ["new", "New provider"]]);
  assert.equal(plan.rows[1].intent, "pay_internet_postpaid");
  assert.deepEqual(plan.rows[0].supported_networks, ["mtn", "airtel"]);
});
test("a known code only changes in the columns given", () => {
  const plan = planImport("provider,name,code\nMTN Rwanda,Balance,*182*6*2#", dir);
  assert.deepEqual(plan.rows, [{ slug: "mtn-rwanda-balance", provider: "mtn-rwanda", display_name_en: "Balance", ussd_template: "*182*6*2#" }]);
  assert.equal(plan.lines[0].status, "change");
  assert.equal(plan.live, 1);
});
test("bad rows say why, and stop at the row", () => {
  const plan = planImport("provider,name,code,networks\nMTN Rwanda,Data,*21*1#,\nNew Co,Thing,*5#,\nMTN Rwanda,A,*6#,vodafone\nMTN Rwanda,B,*7#,\nMTN Rwanda,B,*8#,", dir);
  assert.deepEqual(plan.lines.map((l) => l.status), ["error", "error", "error", "new", "error"]);
  assert.match(plan.lines[4].note!, /row 5/);
  assert.match(planImport("name,code\nx,*1#", dir).error!, /provider/);
  assert.match(planImport("provider,name,code,colour\n", dir).error!, /colour/);
});
test("the form's payload keeps the version and refuses bad input", () => {
  const good = { ...EMPTY, provider_id: "p", name: "Menu", slug: "mtn-menu", code: "*182#", category: "mobile_money" };
  const made = toPayload(good, null, null);
  assert.ok(made.ok && made.payload.slug === "mtn-menu" && !("id" in made.payload));
  const edit = toPayload(good, "id", 4);
  assert.ok(edit.ok && edit.payload.expected_version === 4 && !("slug" in edit.payload));
  assert.equal(toPayload({ ...good, source_url: "javascript:x" }, null, null).ok, false);
  assert.equal(toPayload(null, null, null).ok, false);
});
test("search looks at name, code and provider; removed codes are hidden by default", () => {
  const all = [code({}), code({ id: "2", state: "archived" }), code({ id: "3", name: "Send", code: "*182*1#", open_reports: 1 })];
  assert.deepEqual(filterCodes(all, {}).map((c) => c.id), ["1", "3"]);
  assert.deepEqual(filterCodes(all, { q: "mtn *182*6" }).map((c) => c.id), ["1"]);
  assert.deepEqual(filterCodes(all, { state: "reported" }).map((c) => c.id), ["3"]);
});

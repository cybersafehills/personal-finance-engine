import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY, codeProblem, filterServices, fromSettings, linkProblem, serviceProblem, toPayload, toSettings, type Service, type Settings } from "./app-content.ts";

const good = { ...EMPTY, name_en: "Passport", name_fr: "Passeport", hint_en: "Have your ID.", hint_fr: "Avec votre carte.", provider: "DGIE", group_id: "identity", url: "https://irembo.gov.rw/home" };
const settings: Settings = { irembo_bill_mtn: "*182*3*7*{bill}#", irembo_bill_airtel: "*182*4*5*1*{bill}#", bill_starts: ["88", "87"], amounts: [500, 1500], balance_mtn: "*182*6*1#", balance_airtel: "",
  airtel_menu: "*500#", ekash_code: "*182*1*2*{receiver}*{amount}#", ekash_limit: 10000000, groups: [{ id: "land", en: "Land", fr: "Terrain" }] };

test("codes: menus and the exact fields pass, anything else is explained", () => {
  assert.equal(codeProblem("*909#"), null);
  assert.equal(codeProblem("*182*3*7*{bill}#", ["bill"]), null);
  assert.match(codeProblem("*21*1#")!, /forwarding/);
  assert.match(codeProblem("*182*0788123456#")!, /account number/);
  assert.match(codeProblem("*182*{pin}#")!, /cannot ask/);
  assert.match(codeProblem("*182*3#", ["bill"])!, /\{bill\}/);
  assert.match(codeProblem("*1*{bill}*{bill}#", ["bill"])!, /once each/);
});
test("links must be plain https", () => {
  assert.equal(linkProblem("https://new.irembo.gov.rw/service/details?keyword=A%20B(C)&id=1"), null);
  for (const bad of ["http://irembo.gov.rw", "javascript:alert(1)", "https://irembo.gov.rw@evil.example/", "irembo.gov.rw", "https://a.rw:8080/"]) assert.ok(linkProblem(bad), bad);
});
test("a service needs both languages to publish, but not to be a draft", () => {
  assert.equal(serviceProblem(good), null);
  assert.match(serviceProblem({ ...good, hint_fr: "" })!, /French/);
  assert.equal(toPayload({ ...good, name_fr: "", hint_fr: "", url: "" }, null, null, false).ok, true);
  assert.equal(toPayload({ ...EMPTY, name_en: "Only a name" }, null, null, false).ok, false);
});
test("the payload is tidied and keeps the version", () => {
  const made = toPayload({ ...good, fee: "5 000 RWF", menu_code: " *909# " }, "id", 4, true);
  assert.ok(made.ok && made.payload.fee === "5000" && made.payload.menu_code === "*909#" && made.payload.expected_version === 4);
  assert.equal(toPayload({ ...good, fee: "about 500" }, null, null, true).ok, false);
});
test("settings read back as they were, and new categories get a reference", () => {
  const same = toSettings(fromSettings(settings));
  assert.ok(same.ok); assert.deepEqual(same.payload, settings);
  const more = toSettings({ ...fromSettings(settings), amounts: "500, 1 500, 2000", groups: [...settings.groups, { id: "", en: "Land", fr: "Terres" }] });
  assert.ok(more.ok && more.payload.amounts[1] === 1500 && more.payload.groups[1].id === "land_2");
});
test("bad settings name the value to fix", () => {
  const error = (over: object) => { const r = toSettings({ ...fromSettings(settings), ...over }); return r.ok ? "" : r.error; };
  assert.match(error({ irembo_bill_airtel: "*182*4#" }), /^Irembo bill with Airtel/);
  assert.match(error({ ekash_code: "*1*{amount}#" }), /^eKash/);
  assert.match(error({ amounts: "500, 1,500" }), /1500, not 1,500/);
  assert.match(error({ bill_starts: "" }), /Bill numbers/);
  assert.match(error({ groups: [{ id: "land", en: "Land", fr: "" }] }), /French/);
});
test("search ignores accents; removed services are hidden by default", () => {
  const s = (over: Partial<Service>) => ({ id: "1", name_en: "Driving test", name_fr: "Équivalence", provider: "RNP", menu_code: null, state: "published", group_id: "police", ...over }) as Service;
  const all = [s({}), s({ id: "2", state: "removed" }), s({ id: "3", name_fr: null, name_en: "Visa" })];
  assert.deepEqual(filterServices(all, { q: "equivalence" }).map((x) => x.id), ["1"]);
  assert.deepEqual(filterServices(all, {}).map((x) => x.id), ["1", "3"]);
});

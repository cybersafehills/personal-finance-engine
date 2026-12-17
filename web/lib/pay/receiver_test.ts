// Run: deno test lib/pay/receiver_test.ts
// The mobile app's receiver and eKash tests, case for case.
import { assert, assertEquals, assertObjectMatch } from "jsr:@std/assert@1";
import { buildEkashCode } from "./ekash.ts";
import { type ReceiverChoice, readReceiver } from "./receiver.ts";

const read = (text: string, choice: ReceiverChoice = null) => readReceiver(text, "mtn", choice);
const matches = (text: string, expected: Record<string, unknown>, choice: ReceiverChoice = null) =>
  assertObjectMatch(read(text, choice) as unknown as Record<string, unknown>, expected);

Deno.test("an MTN number is an ordinary MoMo send", () => {
  for (const t of ["0780531062", "078 053 1062", "+250 790 000 000"]) assertEquals(read(t).kind, "momo", t);
});

Deno.test("an Airtel number from MTN goes over eKash", () => {
  for (const t of ["0725885223", "073 123 4567", "+250 725 885 223"]) {
    const r = read(t);
    assert(r.kind === "ekash_wallet", t);
    assert(/^07[23]\d{7}$/.test(r.local), t);
  }
});

Deno.test("a bank account goes over eKash, kept as typed", () => {
  for (const t of ["000123456789", "4001234567", "100-22-3344", "ABC12345"]) {
    matches(t, { kind: "ekash_account", account: t, via: "mtn" });
  }
});

Deno.test("a short phone-like number can be a merchant code, with missing digits pointed out", () => {
  for (const [t, missing] of [["078", 7], ["0798", 6], ["072345", 4], ["07312345", 2], ["078053106", 1]] as const) {
    matches(t, { kind: "merchant", code: t, missing });
  }
});

Deno.test("a code without a mobile prefix says nothing is missing", () => {
  for (const t of ["0701234", "0755", "445566"]) {
    const r = read(t);
    assert(r.kind === "merchant" && r.code === t && !("missing" in r), t);
  }
  assert(!("missing" in read("078123", "merchant")));
});

Deno.test("unfinished input waits and is never sent", () => {
  assertEquals(readReceiver("0798", "airtel").kind, "incomplete");
  for (const t of ["0", "07", "12", "+2507805", "250780"]) assertEquals(read(t).kind, "incomplete", t);
});

Deno.test("a merchant code can be corrected to an account, and back", () => {
  for (const t of ["123", "44556", "012345"]) {
    assertEquals(read(t), { kind: "merchant", code: t, canBe: ["account"] });
    matches(t, { kind: "ekash_account", account: t }, "account");
  }
  matches("40012345", { kind: "ekash_account", canBe: ["merchant"] });
  matches("40012345", { kind: "merchant", code: "40012345" }, "merchant");
  matches("4004100123456789", { kind: "ekash_account", canBe: [] });
});

Deno.test("unclear numbers are asked about", () => {
  for (const t of ["781234567", "250781234567", "00250781234567", "0771234567"]) {
    assertEquals(read(t).kind, "ambiguous", t);
    matches(t, { kind: "ekash_account", account: t }, "account");
  }
  assertEquals(read("781234567", "phone"), { kind: "momo", msisdn: "250781234567" });
});

Deno.test("anything that could rewrite a code is refused", () => {
  for (const t of ["*182#", "12#34", "abc"]) assertEquals(read(t).kind, "invalid", t);
});

Deno.test("from Airtel: Airtel sends directly, the rest is eKash, merchants need MTN", () => {
  assertEquals(readReceiver("0725885223", "airtel").kind, "momo");
  for (const [t, kind] of [["0780531062", "ekash_wallet"], ["000123456789", "ekash_account"]]) {
    const r = readReceiver(t, "airtel");
    assert((r.kind === "ekash_wallet" || r.kind === "ekash_account") && r.kind === kind && r.via === "airtel", t);
  }
  assertEquals(readReceiver("445566", "airtel").kind, "needs_mtn");
});

const TEMPLATE = "*182*1*2*{receiver}*{amount}#";

Deno.test("the eKash code carries the receiver and amount", () => {
  assertEquals(buildEkashCode(TEMPLATE, "0781234567", "5000"), {
    ok: true,
    display: "*182*1*2*0781234567*5000#",
    telHref: "tel:*182*1*2*0781234567*5000%23",
  });
  const spaced = buildEkashCode(TEMPLATE, "0001 2345 678", "25000");
  assert(spaced.ok && spaced.display === "*182*1*2*00012345678*25000#");
});

Deno.test("the eKash code needs both values and refuses anything that rewrites it", () => {
  assert(!buildEkashCode(TEMPLATE, "", "5000").ok);
  assert(!buildEkashCode(TEMPLATE, "0781234567", "").ok);
  assert(!buildEkashCode(TEMPLATE, "078*1#", "5000").ok);
  assert(!buildEkashCode(TEMPLATE, "07812{34}", "5000").ok);
  for (const amount of ["0", "50.5", "-5", "5,000"]) assert(!buildEkashCode(TEMPLATE, "0781234567", amount).ok, amount);
});

Deno.test("varied bank IDs are kept, with no USSD or URI injection", () => {
  for (const id of ["001-234-56", "BK/001.234_5", "00001234567890123456789012345678901234567890"]) {
    const code = buildEkashCode(TEMPLATE, id, "5000");
    assert(code.ok && code.display === `*182*1*2*${id}*5000#`, id);
  }
  for (const id of ["001#*1", "tel:123", "001?x=1", "001%23", "001{amount}", "001\\23"]) {
    assert(!buildEkashCode(TEMPLATE, id, "5000").ok, id);
  }
});

Deno.test("a directory template without both slots builds nothing", () => {
  assert(!buildEkashCode("*182*1*2#", "0781234567", "5000").ok);
});

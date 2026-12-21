import { assertEquals } from "jsr:@std/assert@1";
import { airtimeRoute, METER_RE } from "./utility.ts";
import { buildUssdInstruction } from "./instruction.ts";

const mtn = { payerNetwork: "mtn" as const, recipientNetwork: "mtn" as const };
const ME = "250781234567";
const THEM = "250791112222";

Deno.test("airtime with no number targets the dialing SIM; explicit primary stays named", () => {
  assertEquals(airtimeRoute({ ...mtn, recipient: null, primary: null }), { ok: true, intent: "buy_airtime" });
  assertEquals(airtimeRoute({ ...mtn, recipient: ME, primary: ME }), { ok: true, intent: "buy_airtime_other" });
});

Deno.test("airtime for any other number names the receiver", () => {
  assertEquals(airtimeRoute({ ...mtn, recipient: THEM, primary: ME }), { ok: true, intent: "buy_airtime_other" });
  assertEquals(airtimeRoute({ ...mtn, recipient: THEM, primary: null }), { ok: true, intent: "buy_airtime_other" });
});

Deno.test("airtime to another network is refused, not dialled", () => {
  const res = airtimeRoute({ recipient: "250731112222", primary: ME, payerNetwork: "mtn", recipientNetwork: "airtel" });
  assertEquals(res.ok, false);
});

Deno.test("a primary number on another network is not the SIM that dials", () => {
  const res = airtimeRoute({ recipient: "250731112222", primary: "250731112222", payerNetwork: "mtn", recipientNetwork: "airtel" });
  assertEquals(res.ok, false);
});

const intent = {
  payment_type: "pay_person",
  currency: "RWF",
  amount_minor: 1500,
  recipient_msisdn_normalized: THEM,
  merchant_code: null,
  meter_number: "04123456789",
  billing_reference: null,
  government_reference: null,
};
const param = (key: string, kind: "amount" | "phone" | "meter_number") => ({
  key, kind, required: true, format_regex: null, min_length: null, max_length: null,
});
const dial = (ussd_template: string, parameters: ReturnType<typeof param>[]) => {
  const out = buildUssdInstruction(intent, { state: "published", ussd_template, accepts_parameters: true, parameters });
  return out?.ok ? out.dial : out;
};

// The exact strings the migration publishes.
Deno.test("the three utility codes fill in the supplied order", () => {
  assertEquals(dial("*182*2*1*1*1*{amount}#", [param("amount", "amount")]), "*182*2*1*1*1*1500#");
  assertEquals(
    dial("*182*2*1*1*2*{amount}*{phone}#", [param("amount", "amount"), param("phone", "phone")]),
    "*182*2*1*1*2*1500*0791112222#",
  );
  assertEquals(
    dial("*720*1*{meter}*{amount}#", [param("meter", "meter_number"), param("amount", "amount")]),
    "*720*1*04123456789*1500#",
  );
});

Deno.test("a meter number is 6 to 20 digits and cannot rewrite the code", () => {
  assertEquals(METER_RE.test("04123456789"), true);
  for (const bad of ["12345", "123456*1", "1234567#", "", "1".repeat(21)]) assertEquals(METER_RE.test(bad), false);
});

Deno.test("legacy airtime draft with a named recipient cannot dial a self template", () => {
  assertEquals(buildUssdInstruction({ ...intent, payment_type: "buy_airtime" }, {
    state: "published", ussd_template: "*182*2*1#", accepts_parameters: false, parameters: [],
  }), null);
});

Deno.test("held service codes cannot generate dial links even for an administrator", () => {
  assertEquals(buildUssdInstruction(intent, { state: "temporarily_unavailable", ussd_template: "*182#", accepts_parameters: false, parameters: [] }), null);
});

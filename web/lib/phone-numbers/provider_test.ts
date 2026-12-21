import { assertEquals } from "jsr:@std/assert@1";
import { smsUrl, smsCharge, submitSms } from "./provider.ts";

const config = { url: "http://127.0.0.1:3424/v1/sms/", token: "dummy", sender: "OneLedger", minorScale: 1, noncharged: ["400"] };
const number = "250781234567";
const text = "123456 is your OneLedger code.";

Deno.test("stand-in is explicit, localhost only and never falls back", () => {
  assertEquals(smsUrl(), "https://api.pindo.io/v1/sms/");
  assertEquals(smsUrl("log"), null);
  assertEquals(smsUrl("stand-in"), null);
  assertEquals(smsUrl("stand-in", "http://127.0.0.1:3424", "e2e-stand-in"), config.url);
  assertEquals(smsUrl("stand-in", "https://example.com", "e2e-stand-in"), null);
  assertEquals(smsUrl("stand-in", "http://127.0.0.1:3424", "real-token"), null);
  assertEquals(smsUrl("stand-in", "http://127.0.0.1:3424", "e2e-stand-in", "1"), null);
});
Deno.test("documented Pindo response keeps safe metadata only", async () => {
  const fake = async (input: string | URL | Request, init?: RequestInit) => {
    assertEquals(input, config.url);
    assertEquals(init?.method, "POST");
    assertEquals(init?.redirect, "error");
    assertEquals(init?.headers, { authorization: "Bearer dummy", "content-type": "application/json" });
    assertEquals(JSON.parse(String(init?.body)), { to: `+${number}`, text, sender: "OneLedger" });
    return Response.json({ sms_id: "out_sms_fake", status: "sent", total_cost: 10, text, token: config.token }, { status: 201 });
  };
  assertEquals(await submitSms(config, number, text, fake as typeof fetch), { state: "accepted", providerId: "out_sms_fake", charge: 10 });
});
Deno.test("a confirmed refusal releases quota, ambiguous responses do not retry", async () => {
  for (const [status, state] of [[400, "not_sent"], [429, "unknown"], [503, "unknown"], [200, "unknown"], [201, "unknown"]] as const) {
    let calls = 0;
    const fake = async () => { calls++; return Response.json({ error: text }, { status }); };
    assertEquals(await submitSms(config, number, text, fake as typeof fetch), { state });
    assertEquals(calls, 1);
  }
  let calls = 0;
  const aborted = async () => { calls++; throw new Error(text); };
  assertEquals(await submitSms(config, number, text, aborted as typeof fetch), { state: "unknown" });
  assertEquals(calls, 1);
});
Deno.test("charges are rounded conservatively and reject unknown values", () => {
  assertEquals(smsCharge(0.006, 100), 1);
  assertEquals(smsCharge(10, 1), 10);
  for (const value of [null, "10", -1, Infinity, NaN]) assertEquals(smsCharge(value, 1), null);
});

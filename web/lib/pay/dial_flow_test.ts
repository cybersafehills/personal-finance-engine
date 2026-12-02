// Run: deno test lib/pay/dial_flow_test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { mayDialNow, type DialGateInput } from "./dial-gate.ts";
import { createKeyTracker } from "./key.ts";
import { initialsOf, isRecentSuccess, payPhase, payStep, phaseCopy } from "./phase.ts";

const ok: DialGateInput = {
  canDial: true, fromLink: false, existed: false, codeOk: true,
  sessionFresh: true, offerPending: false, startedSplit: false,
};

Deno.test("one tap dials only a brand-new, unlinked, fresh draft with a valid code", () => {
  assertEquals(mayDialNow(ok), true);
  for (const off of [
    { canDial: false }, { fromLink: true }, { existed: true }, { codeOk: false },
    { sessionFresh: false }, { offerPending: true }, { startedSplit: true },
  ]) assertEquals(mayDialNow({ ...ok, ...off }), false, JSON.stringify(off));
});

Deno.test("the request id holds for the same request and changes with any edit", () => {
  let n = 0;
  const keys = createKeyTracker(() => `k${++n}`);
  const a = keys.keyFor("pay_person|0781|acc|5000");
  assertEquals(keys.keyFor("pay_person|0781|acc|5000"), a);
  const b = keys.keyFor("pay_person|0781|acc|6000");
  assertEquals(b === a, false);
  assertEquals(keys.keyFor("pay_person|0781|acc|6000"), b);
});

Deno.test("phases and steps follow the payment state", () => {
  assertEquals(payPhase("draft"), null);
  assertEquals(payPhase("awaiting_verification"), "waiting");
  assertEquals(payPhase("successful"), "success");
  assertEquals(payPhase("expired"), "failure");
  assertEquals(payPhase("cancelled"), null);
  assertEquals([payStep("draft"), payStep("initiated"), payStep("successful")], [1, 3, null]);
});

Deno.test("only the provider's evidence says 'Money sent'", () => {
  const sent = phaseCopy("success", { state: "successful", verified: true }, "5,000 RWF", "Aline");
  const self = phaseCopy("success", { state: "successful", verified: false }, "5,000 RWF", "Aline");
  assertEquals(sent.title, "Money sent");
  assertEquals(self.title, "Marked as sent");
  assertEquals(self.body.includes("you confirmed"), true);
  // Neither an expiry nor a reversal says "no money was sent".
  assertEquals(phaseCopy("failure", { state: "reversed", verified: false }, "", null).body.includes("No money was sent"), false);
  assertEquals(phaseCopy("failure", { state: "expired", verified: false }, "", null).body.startsWith("No confirmation"), true);
});

Deno.test("a success sheet is for a payment that went through just now", () => {
  const now = Date.parse("2026-12-02T10:00:00Z");
  assertEquals(isRecentSuccess("2026-12-02T09:55:00Z", now), true);
  assertEquals(isRecentSuccess("2026-12-02T09:00:00Z", now), false);
  assertEquals(isRecentSuccess("not a date", now), false);
});

Deno.test("initials", () => {
  assertEquals(initialsOf("Aline Uwase"), "AU");
  assertEquals(initialsOf("  mum "), "M");
  assertEquals(initialsOf("12345"), "");
});

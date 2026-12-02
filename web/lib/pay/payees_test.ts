// Run: deno test lib/pay/payees_test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { matchingSaved, recentPayees, savedPayee } from "./payees.ts";
import { readReceiver } from "./receiver.ts";

const row = (extra: Record<string, string | null>) => ({
  id: "s1", display_name: "Mum", kind: "phone", normalized_msisdn: null, merchant_code: null, account_reference: null, ...extra,
});
const sent = (id: string, ref: string, name: string, type = "send_money") => ({
  id, transaction_type: type, counterparty_reference: ref, counterparty_name: name,
});

Deno.test("a saved payee fills the box with what it is already known to be", () => {
  assertEquals(savedPayee(row({ normalized_msisdn: "250788000111" })), {
    key: "s:s1", savedId: "s1", name: "Mum", text: "078 800 0111", choice: "phone",
  });
  assertEquals(savedPayee(row({ kind: "merchant", merchant_code: "445566" }))?.choice, "merchant");
  assertEquals(savedPayee(row({ kind: "other", account_reference: "000123" }))?.choice, "account");
  assertEquals(savedPayee(row({})), null);
  // A biller or meter reference is not a bank account.
  assertEquals(savedPayee(row({ kind: "biller", account_reference: "WASAC-123" })), null);
  assertEquals(savedPayee(row({ kind: "meter", account_reference: "0123456789" })), null);
});

Deno.test("recent payees are one per receiver, newest first, under the saved name", () => {
  const mum = savedPayee(row({ normalized_msisdn: "250788000111" }))!;
  const out = recentPayees([
    sent("t1", "0788000111", "MARIE U"),
    sent("t2", "445566", "Grocer", "merchant_payment"),
    sent("t3", "250788000111", "MARIE U"),
    sent("t4", "abc", "Unreadable"),
  ], [mum]);
  assertEquals(out.map((p) => p.name), ["Mum", "Grocer"]);
});

Deno.test("a draft points at a saved payee only when kind and number both match", () => {
  const mum = savedPayee(row({ normalized_msisdn: "250788000111" }))!;
  const bank = savedPayee(row({ id: "s2", kind: "other", account_reference: "445566" }))!;
  const match = (text: string, choice: "merchant" | "account" | null = null) =>
    matchingSaved([mum, bank], readReceiver(text, "mtn", choice))?.choice;
  assertEquals(match("+250 788 000 111"), "phone");
  assertEquals(match("0788000112"), undefined);
  assertEquals(match(""), undefined);
  // The same digits as a merchant code are not the saved bank account.
  assertEquals(match("445566"), undefined);
  assertEquals(match("445566", "account"), "account");
});

import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { amountReading, typedAmount } from "./typed-amount.ts";

Deno.test("typedAmount: grouped francs are thousands, a decimal comma is cents", () => {
  assertEquals(typedAmount("5.000", "RWF"), { ok: true, minor: 5000n });
  assertEquals(typedAmount("5,000", "RWF"), { ok: true, minor: 5000n });
  assertEquals(typedAmount("12,50", "EUR"), { ok: true, minor: 1250n });
});

Deno.test("typedAmount: a refusal says what to type", () => {
  const error = (text: string, currency: "RWF" | "EUR") => {
    const r = typedAmount(text, currency, "Own message.");
    return r.ok ? "" : r.error;
  };
  assertStringIncludes(error("12.50", "RWF"), "RWF has no decimals");
  assertStringIncludes(error("5.000", "EUR"), "read two ways");
  assertStringIncludes(error("-5", "EUR"), "negative");
  assertEquals(error("abc", "RWF"), "Own message.");
});

Deno.test("amountReading: the amount as it will be saved, or nothing", () => {
  assertEquals(amountReading("5.000", "RWF"), "Amount: 5,000 RWF");
  assertEquals(amountReading("12.50", "RWF"), null);
  assertEquals(amountReading("5,000", "EUR"), null);
  assertEquals(amountReading("5", "KES"), null);
});

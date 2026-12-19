import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import { generateCode, hashCode, smsText } from "./otp.ts";

Deno.test("a code is six digits, and varies", () => {
  const codes = Array.from({ length: 50 }, generateCode);
  for (const c of codes) assert(/^\d{6}$/.test(c));
  assert(new Set(codes).size > 45);
});

Deno.test("the stored hash is bound to the secret, person, number and code", async () => {
  const base = await hashCode("s", "u", "250781234567", "123456");
  assertEquals(base, await hashCode("s", "u", "250781234567", "123456"));
  for (const other of [["x", "u", "250781234567", "123456"], ["s", "v", "250781234567", "123456"], ["s", "u", "250791112222", "123456"], ["s", "u", "250781234567", "000000"]]) {
    assertNotEquals(base, await hashCode(other[0], other[1], other[2], other[3]));
  }
});

Deno.test("the message carries the code and fits one SMS", () => {
  assert(smsText("123456").startsWith("123456 "));
  assert(smsText("123456").length <= 160);
});

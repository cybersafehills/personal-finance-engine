import { assert, assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import { equalHash, generateCode, hashCode } from "./otp.ts";
import { PHONE_SERVER_WORDS, smsLocale } from "./words.ts";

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

Deno.test("the message carries the code and fits one SMS in each language", () => {
  for (const words of Object.values(PHONE_SERVER_WORDS)) {
    const text = words.sms("123456");
    assert(text.startsWith("123456 "));
    // Plain ASCII keeps one message at 160 characters.
    assert(/^[\x20-\x7e]{1,160}$/.test(text));
  }
});

Deno.test("only a language the app offers is used", () => {
  assertEquals(smsLocale("fr"), "fr");
  for (const other of ["en", "rw", "FR", "", undefined, 1]) assertEquals(smsLocale(other), "en");
});

Deno.test("challenge-specific hashes use fixed-length comparison", async () => {
  const a = await hashCode("secret", "user", "250781234567", "123456", "challenge-1");
  const b = await hashCode("secret", "user", "250781234567", "123456", "challenge-2");
  assert(equalHash(a, a));
  assert(!equalHash(a, b));
  assert(!equalHash(a, ""));
  assert(!equalHash(a, "z".repeat(64)));
});

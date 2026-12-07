import { assertEquals } from "jsr:@std/assert@1";
import { referralPath, referralUrl } from "./links.ts";
Deno.test("referral links contain only a constrained opaque code on the configured https origin", () => {
  const code = "a".repeat(32);
  assertEquals(referralUrl("https://oneledger.me", code), `https://oneledger.me/join/${code}`);
  for (const origin of ["http://oneledger.me", "https://user:pass@oneledger.me", "https://oneledger.me/other", "https://oneledger.me?next=evil"]) assertEquals(referralUrl(origin, code), null);
  for (const invalid of ["", "a".repeat(31), "A".repeat(32), "../signup", "test@example.com"]) assertEquals(referralPath(invalid), null);
});

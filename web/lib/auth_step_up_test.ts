import { assertEquals } from "jsr:@std/assert@1";

import { openBeforeSecondFactor, owesSecondFactor } from "./auth/step-up.ts";

const token = (aal: string) => `h.${btoa(JSON.stringify({ aal }))}.s`;
const verified = [{ status: "verified" }];

Deno.test("only a verified factor on a one-factor session owes a code", () => {
  assertEquals(owesSecondFactor(token("aal1"), verified), true);
  assertEquals(owesSecondFactor(token("aal2"), verified), false);
  assertEquals(owesSecondFactor(token("aal1"), []), false);
  assertEquals(owesSecondFactor(token("aal1"), [{ status: "unverified" }]), false);
  assertEquals(owesSecondFactor(token("aal1"), undefined), false);
  // An unreadable or missing token is not proof of a second factor.
  assertEquals(owesSecondFactor(null, verified), true);
  assertEquals(owesSecondFactor("not-a-token", verified), true);
});

Deno.test("data pages wait for the code; sign-in and public pages do not", () => {
  for (const path of ["/", "/transactions", "/budgets/1/export", "/settings/security", "/invite/abc", "/api/spaces", "/authors", "/reports"]) {
    assertEquals(openBeforeSecondFactor(path), false, path);
  }
  for (const path of ["/auth/mfa", "/auth/reset-password/confirm", "/legal/android-privacy", "/login", "/r/abc", "/api/verify/abc"]) {
    assertEquals(openBeforeSecondFactor(path), true, path);
  }
});

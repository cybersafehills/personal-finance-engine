import { assertEquals } from "jsr:@std/assert@1";

import { accountBlocked, openBeforeSecondFactor, owesReenrollment, owesSecondFactor } from "./auth/step-up.ts";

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

Deno.test("a recovered account owes set-up until its session is two-step", () => {
  assertEquals(owesReenrollment(token("aal1"), { mfa_reenroll: true }), true);
  assertEquals(owesReenrollment(null, { mfa_reenroll: true }), true);
  assertEquals(owesReenrollment(token("aal2"), { mfa_reenroll: true }), false);
  assertEquals(owesReenrollment(token("aal1"), { mfa_reenroll: false }), false);
  assertEquals(owesReenrollment(token("aal1"), undefined), false);
});

Deno.test("an account is blocked only until its date passes", () => {
  const now = Date.parse("2026-12-29T10:00:00Z");
  assertEquals(accountBlocked({ banned_until: "2026-12-31T21:59:59Z" }, now), true);
  assertEquals(accountBlocked({ banned_until: "2026-12-28T21:59:59Z" }, now), false);
  assertEquals(accountBlocked({ banned_until: null }, now), false);
  assertEquals(accountBlocked({}, now), false);
  assertEquals(accountBlocked(null, now), false);
});

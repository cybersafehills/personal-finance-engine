import { assert, assertEquals } from "jsr:@std/assert@1";
import { foldEmailHeader, foldPoseForEmail, foldPoseForNotification } from "./fold.ts";
import { shouldDiscardGreeting, shouldMarkGreeting } from "./signin-greeting.ts";

Deno.test("Fold never decorates warnings, access, money or security messages", () => {
  for (
    const key of [
      "budget.threshold",
      "budget.exceeded",
      "transaction.large",
      "member.joined",
      "member.removed",
      "goal.contribution",
      "integration.webhook_failing",
      "integration.ledger_needs_auth",
      "integration.scheduled_export_failed",
      "something.new",
      "toString",
      "__proto__",
    ]
  ) assertEquals(foldPoseForNotification(key), null, key);
  for (const category of ["invite", "sign_in", "lockout", "scheduled_statement", "other", "constructor"]) {
    assertEquals(foldPoseForEmail(category), null, category);
  }
});

Deno.test("the forecast notification stays plain: its text can be a warning", () => {
  assertEquals(foldPoseForNotification("insight.forecast_update"), null);
});

Deno.test("a calm daily report may carry Fold; one with watch-outs may not", () => {
  assertEquals(foldPoseForEmail("daily_report"), "spending-review");
  assert(foldEmailHeader("daily_report", "https://oneledger.me", true, 0) !== "");
  assertEquals(foldEmailHeader("daily_report", "https://oneledger.me", true, 1), "");
});

Deno.test("the email image is a fixed https first-party PNG with no query", () => {
  const html = foldEmailHeader("daily_report", "https://oneledger.me", true, 0);
  assert(html.includes('src="https://oneledger.me/brand/oneledger/fold/v1/email-spending-review.png"'));
  assert(html.includes('alt=""'));
  assert(!html.includes("?"));
});

Deno.test("the email image is omitted when it could not render safely", () => {
  assertEquals(foldEmailHeader("daily_report", "https://oneledger.me", false, 0), "");
  assertEquals(foldEmailHeader("daily_report", "http://localhost:3000", true, 0), "");
  assertEquals(foldEmailHeader("daily_report", undefined, true, 0), "");
  assertEquals(foldEmailHeader("daily_report", 'https://x"onerror="y', true, 0), "");
  assertEquals(foldEmailHeader("sign_in", "https://oneledger.me", true, 0), "");
});

Deno.test("only an explicit sign-in headed for Home can greet", () => {
  assert(shouldMarkGreeting("/"));
  for (const deepLink of ["/transactions/1", "/invite/abc", "/?x=1", "/pay"]) {
    assert(!shouldMarkGreeting(deepLink), deepLink);
  }
});

Deno.test("the marker survives MFA and is discarded by any other first screen", () => {
  for (const path of ["/", "/login", "/auth/mfa"]) assert(!shouldDiscardGreeting(path), path);
  for (const path of ["/onboarding", "/onboarding/profile", "/transactions", "/inbox"]) {
    assert(shouldDiscardGreeting(path), path);
  }
});

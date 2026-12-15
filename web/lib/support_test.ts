import { assertEquals, assert } from "jsr:@std/assert@1";
import {
  cleanContext,
  cleanText,
  parseNewRequest,
  parseReply,
  statusLabel,
  supportEnabled,
  supportFailure,
} from "./support/model.ts";

const TOKEN = "11111111-1111-4111-8111-111111111111";

Deno.test("support is dark unless the flag is exactly 'true'", () => {
  assertEquals(supportEnabled("true"), true);
  assertEquals(supportEnabled("TRUE"), false);
  assertEquals(supportEnabled("1"), false);
  assertEquals(supportEnabled(undefined), false);
});

Deno.test("text is trimmed, bounded and free of control characters", () => {
  assertEquals(cleanText("  hello  ", 3, 10), "hello");
  assertEquals(cleanText("ab", 3, 10), null);
  assertEquals(cleanText("x".repeat(11), 3, 10), null);
  assertEquals(cleanText("bad\u0007text", 1, 20), null);
  assertEquals(cleanText("line one\nline two\ttabbed", 1, 50), "line one\nline two\ttabbed");
  assertEquals(cleanText(42, 1, 5), null);
});

Deno.test("a new request is validated field by field", () => {
  const ok = parseNewRequest({ clientToken: TOKEN, category: "other", subject: "Hello there", body: "A real question" });
  assert(!("error" in ok));
  if (!("error" in ok)) assertEquals(ok.context, null);
  assertEquals(parseNewRequest({ clientToken: "nope", category: "other", subject: "Hello", body: "A real question" }), { error: "invalid_request" });
  assertEquals(parseNewRequest({ clientToken: TOKEN, category: "unsorted", subject: "Hello", body: "A real question" }), { error: "invalid_category" });
  assertEquals(parseNewRequest({ clientToken: TOKEN, category: "other", subject: "ab", body: "A real question" }), { error: "invalid_subject" });
  assertEquals(parseNewRequest({ clientToken: TOKEN, category: "other", subject: "Hello", body: "no" }), { error: "invalid_body" });
  assertEquals(parseNewRequest(null), { error: "invalid_request" });
  assertEquals(parseNewRequest([]), { error: "invalid_request" });
});

Deno.test("attached context is limited to three short chosen fields", () => {
  assertEquals(cleanContext(undefined), null);
  assertEquals(cleanContext({}), null);
  assertEquals(cleanContext({ platform: "ios", app_version: "1.4.0", screen: "Wallets" }), { platform: "ios", app_version: "1.4.0", screen: "Wallets" });
  assertEquals(cleanContext({ device_id: "abc" }), "invalid");
  assertEquals(cleanContext({ platform: "toaster" }), "invalid");
  assertEquals(cleanContext({ screen: "<script>" }), "invalid");
  assertEquals(cleanContext({ screen: "x".repeat(41) }), "invalid");
  assertEquals(cleanContext(["ios"]), "invalid");
});

Deno.test("a reply needs a token and a body", () => {
  assertEquals(parseReply({ clientToken: TOKEN, body: " thanks " }), { clientToken: TOKEN, body: "thanks" });
  assertEquals(parseReply({ clientToken: TOKEN, body: "  " }), { error: "invalid_body" });
  assertEquals(parseReply({ body: "hi" }), { error: "invalid_request" });
});

Deno.test("database errors become safe messages, never raw text", () => {
  assertEquals(supportFailure({ message: "rate_limited" }).status, 429);
  assertEquals(supportFailure({ message: "request_closed" }).status, 409);
  assertEquals(supportFailure({ message: "cannot_reopen" }).status, 409);
  assertEquals(supportFailure({ message: "not_found" }).status, 404);
  const unknown = supportFailure({ message: 'relation "console_support_tickets" does not exist' });
  assertEquals(unknown.status, 503);
  assert(!unknown.message.includes("console_support_tickets"));
});

Deno.test("escalated is never a customer status; labels are plain", () => {
  assertEquals(statusLabel("waiting_for_you"), "Waiting for you");
  assertEquals(statusLabel("in_progress"), "In progress");
  assertEquals(statusLabel("escalated"), "Open");
});

import { publicSupportEmail } from "./support/public-contact.ts";

Deno.test("the public support mailbox must be @cybersafehills.com and is never assumed", () => {
  assertEquals(publicSupportEmail(undefined), null);
  assertEquals(publicSupportEmail(""), null);
  assertEquals(publicSupportEmail("help@oneledger.me"), null);
  assertEquals(publicSupportEmail("help@cybersafehills.com.evil.test"), null);
  assertEquals(publicSupportEmail("a b@cybersafehills.com"), null);
  assertEquals(publicSupportEmail(" Help@CyberSafeHills.com "), "help@cybersafehills.com");
});

Deno.test("a switched-off support error is mapped to a safe unavailable answer", () => {
  assertEquals(supportFailure({ message: "support_disabled" }).status, 404);
});

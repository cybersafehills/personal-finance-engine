import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { emailLink, linkMessage, linkUrl, newLinkToken } from "./partner-links.ts";

test("a link token has the shape the customer app accepts and only its digest is for storage", () => {
  const a = newLinkToken(), b = newLinkToken();
  assert.match(a.token, /^[A-Za-z0-9_-]{43}$/);
  assert.match(a.hash, /^[0-9a-f]{64}$/);
  assert.equal(a.hash, createHash("sha256").update(a.token, "utf8").digest("hex"));
  assert.notEqual(a.token, b.token);
});

test("the link points at the customer app", () => {
  assert.equal(linkUrl("t", undefined), "https://app.oneledger.me/advertiser/t");
  assert.equal(linkUrl("t", "http://localhost:3000/"), "http://localhost:3000/advertiser/t");
});

test("the message carries the link and its last day", () => {
  const m = linkMessage("Acme", "https://x/y", "20 January 2027", "Ann");
  assert.ok(m.startsWith("Hello Ann,") && m.includes("https://x/y") && m.includes("20 January 2027"));
});

test("emailing sends the token and the staff member's own access token, and says what went wrong", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const reply = (status: number, body: unknown) => (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  assert.equal(await emailLink("jwt", "tok", "a@b.co", reply(200, { ok: true })), null);
  assert.equal(calls[0].url, "https://app.oneledger.me/api/partner-links/email");
  assert.equal(new Headers(calls[0].init.headers).get("authorization"), "Bearer jwt");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { token: "tok", to: "a@b.co" });
  assert.match((await emailLink("jwt", "tok", "a@b.co", reply(400, { error: "too_many_emails" })))!, /5 times/);
  assert.match((await emailLink("jwt", "tok", "a@b.co", reply(502, { error: "send_failed" })))!, /not sent/);
  assert.match((await emailLink("jwt", "tok", "a@b.co", (async () => { throw new Error("offline"); }) as unknown as typeof fetch))!, /not sent/);
});

test("two addresses or a broken one are refused before anything is sent", async () => {
  const never = (async () => assert.fail("nothing should be sent")) as unknown as typeof fetch;
  for (const to of ["", "a@b", "a@b.co,c@d.co", "a@b.co c@d.co"]) assert.equal(await emailLink("jwt", "tok", to, never), "Enter one valid email address.");
});

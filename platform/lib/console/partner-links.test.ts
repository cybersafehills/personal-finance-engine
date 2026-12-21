import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { linkMessage, linkUrl, mailtoHref, newLinkToken } from "./partner-links.ts";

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

test("an address cannot smuggle extra mail headers", () => {
  assert.ok(mailtoHref("a@b.co", "s", "b").startsWith("mailto:a%40b.co?subject=s"));
  assert.ok(mailtoHref("a@b.co?bcc=x@y.z", "s", "b").startsWith("mailto:?subject"));
});

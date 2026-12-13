import { assert, assertEquals } from "jsr:@std/assert@1";
import { parsePemBundle, verifyAppleJws } from "./apple-jws.ts";

import { fx } from "./fixtures/test-chain.ts";
const roots = parsePemBundle(fx.rootPem);
const now = new Date("2027-01-15T00:00:00Z");

Deno.test("jws: a payload signed by a chain ending in the pinned root verifies", async () => {
  const r = await verifyAppleJws<{ notificationType: string }>(fx.good, roots, now);
  assert(r.ok && r.payload.notificationType === "DID_RENEW");
});
Deno.test("jws: a chain ending in an unpinned root is rejected", async () => {
  assertEquals(await verifyAppleJws(fx.rogueChain, roots, now), { ok: false, reason: "chain_broken" }); // a forged root never signed the intermediate
  assertEquals(await verifyAppleJws(fx.good, parsePemBundle(fx.roguePem), now), { ok: false, reason: "untrusted_root" });
});
Deno.test("jws: a payload signed with the wrong key is rejected", async () => {
  assertEquals(await verifyAppleJws(fx.wrongKey, roots, now), { ok: false, reason: "bad_signature" });
});
Deno.test("jws: a broken chain is rejected", async () => {
  assertEquals((await verifyAppleJws(fx.brokenChain, roots, now)).ok, false);
});
Deno.test("jws: tampered payload, malformed input and a missing pin all fail closed", async () => {
  const [h, p, s] = fx.good.split(".");
  const forged = btoa(JSON.stringify({ notificationType: "SUBSCRIBED" })).replace(/=+$/, "");
  assertEquals((await verifyAppleJws(`${h}.${forged}.${s}`, roots, now)).ok, false);
  assertEquals((await verifyAppleJws("not-a-jws", roots, now)).ok, false);
  assertEquals(await verifyAppleJws(fx.good, [], now), { ok: false, reason: "no_pinned_root" });
  assert(p.length > 0);
});
Deno.test("jws: expired certificates are rejected", async () => {
  assertEquals(await verifyAppleJws(fx.good, roots, new Date("2200-01-01T00:00:00Z")), { ok: false, reason: "cert_expired" });
});

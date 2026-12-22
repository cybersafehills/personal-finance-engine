import { assertEquals } from "jsr:@std/assert@1";
import { clientIp } from "./client-ip.ts";

const h = (init: Record<string, string>) => new Headers(init);

Deno.test("on Vercel, the address Vercel saw wins over anything else in the request", () => {
  assertEquals(
    clientIp(h({ "x-vercel-forwarded-for": "41.186.0.9", "x-real-ip": "1.1.1.1", "x-forwarded-for": "6.6.6.6, 41.186.0.9" }), true),
    "41.186.0.9",
  );
  assertEquals(clientIp(h({ "x-real-ip": "41.186.0.9", "x-forwarded-for": "6.6.6.6" }), true), "41.186.0.9");
  assertEquals(clientIp(h({ "x-forwarded-for": "41.186.0.9" }), true), "41.186.0.9");
});

Deno.test("elsewhere, a caller's own entries and Vercel's headers are not believed", () => {
  const forged = h({ "x-vercel-forwarded-for": "6.6.6.6", "x-real-ip": "6.6.6.6", "x-forwarded-for": "6.6.6.6, 10.0.0.2" });
  assertEquals(clientIp(forged, false), "10.0.0.2");
  assertEquals(clientIp(h({ "x-vercel-forwarded-for": "6.6.6.6" }), false), "unknown");
});

Deno.test("no usable header: everyone shares one bucket, nobody goes uncounted", () => {
  assertEquals(clientIp(h({}), true), "unknown");
  assertEquals(clientIp(h({ "x-forwarded-for": " , " }), true), "unknown");
});

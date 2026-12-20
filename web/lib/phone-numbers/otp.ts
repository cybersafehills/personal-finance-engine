import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";

// The one-time code that proves a mobile number. Pure (Web Crypto only) so it
// runs in a Deno test. The code is stored only as an HMAC under a server secret,
// bound to the person and the number it was sent to.

export const CODE_LENGTH = 6;

/** Six digits, uniformly random (rejection sampling, so no modulo bias). */
export function generateCode(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return String(buf[0] % 1_000_000).padStart(CODE_LENGTH, "0");
}

export async function hashCode(secret: string, userId: string, msisdn: string, code: string, challengeId = ""): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`${challengeId}:${userId}:${msisdn}:${code}`));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function equalHash(left: string, right: string): boolean {
  return /^[0-9a-f]{64}$/.test(left) && /^[0-9a-f]{64}$/.test(right) &&
    timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

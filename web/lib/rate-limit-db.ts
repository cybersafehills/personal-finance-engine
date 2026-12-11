import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";

import { supabaseServer } from "./supabase-server";

// Database-backed, shared across serverless instances (see migration
// 20270212000000_rate_limit_buckets.sql). Fails OPEN: if the limiter itself is
// unreachable we log and let the request through, because refusing every
// signup on the launch day is worse than briefly having no limit.

/** Salted hash so neither an address nor an email is ever stored. */
function hashKey(value: string): string {
  return createHash("sha256")
    .update(`ratelimit:${process.env.SUPABASE_SERVICE_ROLE_KEY}:${value}`)
    .digest("hex")
    .slice(0, 32);
}

export async function requestIp(): Promise<string> {
  const h = await headers();
  return (
    (h.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
    h.get("x-real-ip") ||
    "unknown"
  );
}

/** true = allowed. `subject` is an IP or email; it is hashed before use. */
export async function allowRequest(
  scope: string,
  subject: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await supabaseServer().rpc("consume_rate_limit", {
    p_bucket: `${scope}:${hashKey(subject)}`,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("rate-limit: check failed (allowing)", scope, error.code);
    return true;
  }
  return data !== false;
}

export const TOO_MANY = "Too many attempts. Wait a few minutes, then try again.";

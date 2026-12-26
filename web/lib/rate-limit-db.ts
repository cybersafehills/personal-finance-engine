import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";

import { clientIp } from "./client-ip";
import { supabaseServer } from "./supabase-server";

// Database-backed, shared across serverless instances (see migration
// 20270403000000_rate_limit_buckets.sql). Fails OPEN: if the limiter itself is
// unreachable we log and let the request through, because refusing every
// signup on the launch day is worse than briefly having no limit. Requests that
// cost us money per call use allowPaidRequest, which refuses instead.

/** Salted hash so neither an address nor an email is ever stored. */
function hashKey(value: string): string {
  return createHash("sha256")
    .update(`ratelimit:${process.env.SUPABASE_SERVICE_ROLE_KEY}:${value}`)
    .digest("hex")
    .slice(0, 32);
}

export async function requestIp(): Promise<string> {
  return clientIp(await headers());
}

/** true = allowed. `subject` is an IP or email; it is hashed before use. */
export function allowRequest(
  scope: string,
  subject: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  return consume(scope, subject, limit, windowSeconds, true);
}

/** As allowRequest, but refuses when the limiter can't be reached. */
export function allowPaidRequest(
  scope: string,
  subject: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  return consume(scope, subject, limit, windowSeconds, false);
}

async function consume(
  scope: string,
  subject: string,
  limit: number,
  windowSeconds: number,
  whenUnavailable: boolean,
): Promise<boolean> {
  const { data, error } = await supabaseServer().rpc("consume_rate_limit", {
    p_bucket: `${scope}:${hashKey(subject)}`,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error(`rate-limit: check failed (${whenUnavailable ? "allowing" : "refusing"})`, scope, error.code);
    return whenUnavailable;
  }
  return data !== false;
}

export const TOO_MANY = "Too many attempts. Wait a few minutes, then try again.";

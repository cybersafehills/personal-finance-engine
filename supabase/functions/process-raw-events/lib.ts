// Pure helpers for the raw-events processor. index.ts wires these to the real
// Supabase client and the shared ingestion pipeline; the tests wire plain
// values.

import type { PipelineResult } from "../_shared/ingestion-pipeline.ts";
import { isStaleProcessing } from "../ingest-momo/parser-utils.ts";

/** momo_messages.source of the messages this queue stores. */
export const CAPTURE_SOURCE = "iphone_capture_v2";

export function secretsEqual(
  presented: string | null,
  expected: string,
): boolean {
  if (!presented || presented.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= presented.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return difference === 0;
}

/**
 * Two gates, both required:
 *   DEVICE_PAIRING_V2 = "enabled"          - the capture channel this drains
 *   RAW_EVENTS_PROCESSOR_SECRET (>= 32ch)  - presented in X-Processor-Secret
 */
export function authorizeProcessorRequest(
  request: Request,
  get: (key: string) => string | undefined,
):
  | "ok"
  | "method_not_allowed"
  | "not_found"
  | "unauthorized"
  | "secret_not_configured" {
  if (request.method !== "POST") return "method_not_allowed";
  if (get("DEVICE_PAIRING_V2") !== "enabled") return "not_found";
  const expected = (get("RAW_EVENTS_PROCESSOR_SECRET") ?? "").trim();
  if (expected.length < 32) return "secret_not_configured";
  return secretsEqual(request.headers.get("x-processor-secret"), expected)
    ? "ok"
    : "unauthorized";
}

export type ParseStatusDecision = {
  /** Terminal state to stamp on raw_financial_events, or null to leave it. */
  parseStatus: "normalized" | "rejected" | "superseded" | "failed" | "pending";
  bucket: "processed" | "superseded" | "failed" | "retried";
};

/**
 * Maps a pipeline result onto the evidence row's lifecycle. `db_error` is
 * treated as transient (back to `pending`) until `attempts` hits the cap,
 * then it is parked as `failed` for inspection.
 */
export function decideParseStatus(
  result: PipelineResult,
  attempts: number,
  maxAttempts = 5,
): ParseStatusDecision {
  switch (result.status) {
    case "processed":
      // The pipeline already stamped `normalized` + canonical_transaction_id
      // best-effort; re-assert it so a row is never left in `processing`.
      return { parseStatus: "normalized", bucket: "processed" };
    case "duplicate_transaction":
      return { parseStatus: "superseded", bucket: "superseded" };
    case "needs_review":
    case "account_unavailable":
    case "accounting_failed":
      return { parseStatus: "failed", bucket: "failed" };
    case "db_error":
      return attempts + 1 >= maxAttempts
        ? { parseStatus: "failed", bucket: "failed" }
        : { parseStatus: "pending", bucket: "retried" };
  }
}

/** A message that keeps stopping the reader is not tried for ever. */
export const MAX_READS = 5;

/** What momo_messages says about an earlier attempt at the same message. */
export type EarlierAttempt = {
  processing_status: string;
  source: string | null;
  parse_attempts: number | null;
  last_parse_attempt_at: string | null;
};

/**
 * What to do with a message that is already stored when its event is claimed.
 *
 *   done     it has its transaction, or its answer is final
 *   read     put it through the reader (again)
 *   wait     too early, or the older Shortcut's reader has it: stay in the queue
 *   give_up  it was tried too often
 *
 * "processing" or "failed" without a transaction is an attempt that stopped
 * halfway: the worker died, or the database refused to save. A transaction is
 * unique per message, so reading twice cannot record it twice. The tries are 1,
 * 2, 4 and 8 minutes apart: every new message starts a run, and a short
 * database problem must not use them all up.
 */
export function readAgain(
  earlier: EarlierAttempt | null,
  transactionId: unknown,
  now: number = Date.now(),
): "done" | "read" | "wait" | "give_up" {
  if (!earlier || transactionId) return "done";
  const { processing_status: status, last_parse_attempt_at: last } = earlier;
  // Not recognised when it arrived; a newer reader may know it.
  if (status === "needs_review") return "read";
  if (status !== "processing" && status !== "failed") return "done";
  // Not ours: its reader may still be at work.
  if (
    status === "processing" && earlier.source !== CAPTURE_SOURCE &&
    !isStaleProcessing(last, now)
  ) return "wait";
  const tries = Math.max(1, earlier.parse_attempts ?? 1);
  if (tries >= MAX_READS) return "give_up";
  return now - Date.parse(last ?? "") < 60_000 * 2 ** (tries - 1)
    ? "wait"
    : "read";
}

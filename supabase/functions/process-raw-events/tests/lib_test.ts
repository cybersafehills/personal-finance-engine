import { assertEquals } from "jsr:@std/assert@1";
import {
  authorizeProcessorRequest,
  CAPTURE_SOURCE,
  decideParseStatus,
  MAX_READS,
  readAgain,
  secretsEqual,
} from "../lib.ts";
import type { PipelineResult } from "../../_shared/ingestion-pipeline.ts";

const SECRET = "s".repeat(40);

function req(method: string, header?: string): Request {
  const h = new Headers();
  if (header !== undefined) h.set("x-processor-secret", header);
  return new Request("https://x/process-raw-events", { method, headers: h });
}

Deno.test("secretsEqual: constant-time-ish exact match only", () => {
  assertEquals(secretsEqual("abc", "abc"), true);
  assertEquals(secretsEqual("abc", "abd"), false);
  assertEquals(secretsEqual("ab", "abc"), false);
  assertEquals(secretsEqual(null, "abc"), false);
});

Deno.test("authorizeProcessorRequest: both gates enforced", () => {
  const on = (
    k: string,
  ):
    | string
    | undefined => ({
      DEVICE_PAIRING_V2: "enabled",
      RAW_EVENTS_PROCESSOR_SECRET: SECRET,
    }[k]);

  assertEquals(
    authorizeProcessorRequest(req("GET", SECRET), on),
    "method_not_allowed",
  );
  assertEquals(
    authorizeProcessorRequest(
      req("POST", SECRET),
      (k) => ({ RAW_EVENTS_PROCESSOR_SECRET: SECRET }[k]),
    ),
    "not_found", // DEVICE_PAIRING_V2 unset
  );
  assertEquals(
    authorizeProcessorRequest(
      req("POST", SECRET),
      (k) => ({ DEVICE_PAIRING_V2: "enabled" }[k]),
    ),
    "secret_not_configured",
  );
  assertEquals(
    authorizeProcessorRequest(req("POST", "wrong"), on),
    "unauthorized",
  );
  assertEquals(authorizeProcessorRequest(req("POST", SECRET), on), "ok");
  assertEquals(authorizeProcessorRequest(req("POST"), on), "unauthorized");
});

Deno.test("decideParseStatus: maps every pipeline result", () => {
  const cases: Array<[PipelineResult, string, string]> = [
    [{ status: "processed", transactionId: "t" }, "normalized", "processed"],
    [
      { status: "duplicate_transaction", transactionId: "t" },
      "superseded",
      "superseded",
    ],
    [{ status: "needs_review" }, "failed", "failed"],
    [{ status: "account_unavailable" }, "failed", "failed"],
    [{ status: "accounting_failed" }, "failed", "failed"],
  ];
  for (const [result, parseStatus, bucket] of cases) {
    const d = decideParseStatus(result, 0);
    assertEquals(d.parseStatus, parseStatus);
    assertEquals(d.bucket, bucket);
  }
});

Deno.test("decideParseStatus: db_error retries until the attempt cap, then fails", () => {
  const err: PipelineResult = { status: "db_error" };
  assertEquals(decideParseStatus(err, 0), {
    parseStatus: "pending",
    bucket: "retried",
  });
  assertEquals(decideParseStatus(err, 3), {
    parseStatus: "pending",
    bucket: "retried",
  });
  assertEquals(decideParseStatus(err, 4), {
    parseStatus: "failed",
    bucket: "failed",
  });
  assertEquals(decideParseStatus(err, 9), {
    parseStatus: "failed",
    bucket: "failed",
  });
});

Deno.test("readAgain: an attempt that stopped halfway is read again, a final answer is not", () => {
  const now = Date.parse("2026-12-26T15:00:00Z");
  const next = (
    status: string,
    over: Record<string, unknown> = {},
    txn: string | null = null,
  ) =>
    readAgain(
      {
        processing_status: status,
        source: CAPTURE_SOURCE,
        parse_attempts: 1,
        last_parse_attempt_at: "2026-12-26T14:45:00Z",
        ...over,
      },
      txn,
      now,
    );
  // The worker died, or the database refused to save.
  assertEquals(next("processing"), "read");
  assertEquals(next("failed"), "read");
  assertEquals(next("needs_review"), "read");
  // Already recorded, or already answered.
  for (const s of ["processing", "failed", "needs_review"]) {
    assertEquals(next(s, {}, "txn-1"), "done");
  }
  assertEquals(next("processed"), "done");
  assertEquals(next("rejected"), "done");
  assertEquals(readAgain(null, null, now), "done");
  // Not all tries at once: 1, 2, 4 and 8 minutes apart.
  for (const [tries, minutes] of [[1, 1], [2, 2], [3, 4], [4, 8]]) {
    const ago = (ms: number) => ({
      parse_attempts: tries,
      last_parse_attempt_at: new Date(now - ms).toISOString(),
    });
    assertEquals(next("failed", ago(minutes * 60_000 - 1000)), "wait");
    assertEquals(next("failed", ago(minutes * 60_000)), "read");
  }
  // It keeps stopping the reader.
  assertEquals(next("processing", { parse_attempts: MAX_READS - 1 }), "read");
  assertEquals(next("processing", { parse_attempts: MAX_READS }), "give_up");
  // The older Shortcut's reader is waited for until it is clearly gone.
  const older = { source: "ios_shortcuts" };
  const fresh = { last_parse_attempt_at: "2026-12-26T14:57:00Z" };
  assertEquals(next("processing", { ...older, ...fresh }), "wait");
  assertEquals(next("processing", { ...older, ...fresh }, "txn-1"), "done");
  assertEquals(next("failed", older), "read");
  assertEquals(
    next("processing", {
      ...older,
      last_parse_attempt_at: "2026-12-26T14:44:00Z",
    }),
    "read",
  );
});

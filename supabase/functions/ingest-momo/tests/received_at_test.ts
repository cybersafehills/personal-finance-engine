import { assertEquals } from "jsr:@std/assert@1";
import {
  isStaleProcessing,
  normalizeDeviceReceivedAt,
  safeDbError,
  STALE_PROCESSING_MS,
} from "../parser-utils.ts";

const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);

Deno.test("received_at: a valid ISO instant is canonicalised to UTC", () => {
  assertEquals(
    normalizeDeviceReceivedAt("2026-12-15T10:30:00+02:00", NOW),
    "2026-12-15T08:30:00.000Z",
  );
});

Deno.test("received_at: unparseable or non-string values become null, never an error", () => {
  for (
    const bad of [
      "N/A",
      "",
      "   ",
      42,
      null,
      undefined,
      {},
      "x".repeat(200),
    ]
  ) {
    assertEquals(normalizeDeviceReceivedAt(bad, NOW), null);
  }
});

Deno.test("received_at: implausible instants (pre-2000, far future) are dropped", () => {
  assertEquals(normalizeDeviceReceivedAt("1970-01-01T00:00:00Z", NOW), null);
  assertEquals(normalizeDeviceReceivedAt("2099-01-01T00:00:00Z", NOW), null);
  // Up to a day of device clock skew is tolerated.
  assertEquals(
    normalizeDeviceReceivedAt("2026-12-16T08:00:00Z", NOW),
    "2026-12-16T08:00:00.000Z",
  );
});

Deno.test("stale processing: only an abandoned in-flight message may be retried", () => {
  const now = Date.UTC(2026, 11, 15, 12, 0, 0);
  const iso = (offsetMs: number) => new Date(now - offsetMs).toISOString();
  // A concurrent delivery a few seconds later is still a duplicate.
  assertEquals(isStaleProcessing(iso(5_000), now), false);
  assertEquals(isStaleProcessing(iso(STALE_PROCESSING_MS), now), false);
  // The worker is gone: the redelivery recovers the message.
  assertEquals(isStaleProcessing(iso(STALE_PROCESSING_MS + 1_000), now), true);
  assertEquals(isStaleProcessing(null, now), true);
  assertEquals(isStaleProcessing("not-a-date", now), true);
});

Deno.test("safeDbError: keeps code and message, drops row details (raw SMS, amounts)", () => {
  const logged = safeDbError({
    code: "23514",
    message: 'new row for relation "transactions" violates check constraint',
    details: "Failing row contains (Payment of 5,000 RWF to JOHN DOE ...)",
    hint: null,
  });
  assertEquals(logged, {
    code: "23514",
    message: 'new row for relation "transactions" violates check constraint',
  });
  assertEquals(JSON.stringify(logged).includes("JOHN"), false);
  assertEquals(safeDbError(null), { code: null, message: "unknown_error" });
  assertEquals(safeDbError("boom"), { code: null, message: "unknown_error" });
});
